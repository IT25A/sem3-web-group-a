#include <algorithm>
#include <chrono>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <filesystem>
#include <iostream>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>
#include <fstream>
#include <iterator>

#include <crow.h>
#include <curl/curl.h>
#include <sodium.h>

#include "DataService.h"
#include "SessionStore.h"
#include "Workspace.h"

namespace fs = std::filesystem;

static const fs::path DIST = fs::weakly_canonical(
    std::getenv("STATIC_DIR") ? std::getenv("STATIC_DIR") : "dist"
    );

//responds with a static file which is either a page specific js chunk or index.html if the path is not recognized
static void serveStatic(const std::string& relative, crow::response& res)
{
    std::error_code ec;
    const fs::path file = fs::weakly_canonical(DIST / relative, ec);
    const bool inside = !ec && file.string().rfind(DIST.string() + "/", 0) == 0;
    const bool isAsset = inside && fs::is_regular_file(file, ec);

    const auto ext = file.extension();
    const bool longCache = isAsset && (ext == ".js" || ext == ".css");

    //js files may have infinite expiration dates, since they change on rebuilding the angular project
    res.set_static_file_info_unsafe((isAsset ? file : DIST / "index.html").string());
    res.set_header("Cache-Control", longCache ? "public, max-age=31536000, immutable" : "no-cache");
    res.end();
}

static std::string getCookie(const crow::request& req, const std::string& name)
{
    const std::string header = req.get_header_value("Cookie");
    const std::string key = name + "=";
    size_t pos = 0;
    while (pos < header.size()) {
        size_t end = header.find(';', pos);
        if (end == std::string::npos) end = header.size();
        std::string part = header.substr(pos, end - pos);
        part.erase(0, part.find_first_not_of(' '));
        if (part.rfind(key, 0) == 0) return part.substr(key.size());
        pos = end + 1;
    }
    return "";
}

static std::string sessionCookie(const std::string& token)
{
    return "session=" + token + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" +
           std::to_string(SessionStore::LIFETIME_SECONDS);
}

static bool isString(const crow::json::rvalue& body, const char* key)
{
    return body.has(key) && body[key].t() == crow::json::type::String;
}

static bool validUsername(const std::string& u)
{
    if (u.size() < 3 || u.size() > 32) return false;
    for (unsigned char c : u) {
        if (!std::isalnum(c) && c != '_' && c != '.' && c != '-') return false;
    }
    return true;
}

static bool validPassword(const std::string& p)
{
    return p.size() >= 8 && p.size() <= 128;
}

static bool validEmail(const std::string& e)
{
    if (e.size() < 5 || e.size() > 254) return false;
    for (unsigned char c : e) {
        if (c <= 0x20 || c >= 0x7F || c == '<' || c == '>' || c == '"' || c == ',' || c == ';') {
            return false;
        }
    }
    const auto at = e.find('@');
    return at != std::string::npos && at > 0 && at == e.rfind('@') &&
           e.find('.', at) != std::string::npos;
}

static std::string normalizeEmail(std::string e)
{
    e.erase(0, e.find_first_not_of(" \t"));
    e.erase(e.find_last_not_of(" \t") + 1);
    std::transform(e.begin(), e.end(), e.begin(),
                           [](unsigned char c) { return std::tolower(c); });
    return e;
}

static std::optional<std::string> hashPassword(const std::string& pw)
{
    char hash[crypto_pwhash_STRBYTES];
    if (crypto_pwhash_str(hash, pw.c_str(), pw.size(),
            crypto_pwhash_OPSLIMIT_INTERACTIVE, crypto_pwhash_MEMLIMIT_INTERACTIVE) != 0) {
        return std::nullopt;
    }
    return std::string(hash);
}

static std::string randomHex(size_t bytes)
{
    std::vector<unsigned char> raw(bytes);
    randombytes_buf(raw.data(), raw.size());
    std::string hex(bytes * 2 + 1, '\0');
    sodium_bin2hex(hex.data(), hex.size(), raw.data(), raw.size());
    hex.resize(bytes * 2);
    return hex;
}

static std::string sha256Hex(const std::string& in)
{
    unsigned char out[crypto_hash_sha256_BYTES];
    crypto_hash_sha256(out, reinterpret_cast<const unsigned char*>(in.data()), in.size());
    char hex[sizeof out * 2 + 1];
    sodium_bin2hex(hex, sizeof hex, out, sizeof out);
    return hex;
}

struct MailPayload {
    std::string data;
    size_t pos = 0;
};

static size_t readCallback(char* buf, size_t size, size_t nmemb, void* userp)
{
    auto* p = static_cast<MailPayload*>(userp);
    const size_t n = std::min(size * nmemb, p->data.size() - p->pos);
    std::memcpy(buf, p->data.data() + p->pos, n);
    p->pos += n;
    return n;
}

static bool sendVerificationEmail(const std::string& email, const std::string& link)
{
    const char* host = std::getenv("SMTP_HOST");
    if (!host) {
        std::cout << "[mail] SMTP_HOST nicht gesetzt. Link fuer " << email << ": " << link << std::endl;
        return true;
    }
    const char* port = std::getenv("SMTP_PORT");
    const char* fromEnv = std::getenv("MAIL_FROM");
    const std::string from = fromEnv ? fromEnv : "no-reply@draft-space.local";
    const std::string url = std::string("smtp://") + host + ":" + (port ? port : "1025");

    MailPayload payload;
    std::string& m = payload.data;
    m += "To: <" + email + ">\r\n";
    m += "From: <" + from + ">\r\n";
    m += "Subject: Confirm your email address\r\n";
    m += "MIME-Version: 1.0\r\n";
    m += "Content-Type: text/plain; charset=utf-8\r\n";
    m += "Content-Transfer-Encoding: 8bit\r\n\r\n";
    m += "Hallo,\r\n\r\n";
    m += "bitte bestätige deine E-Mail-Adresse über diesen Link:\r\n\r\n";
    m += link + "\r\n\r\n";
    m += "Wenn du dich nicht registriert hast, kannst du diese Mail ignorieren.\r\n";

    CURL* curl = curl_easy_init();
    if (!curl) {
        return false;
    }
    const std::string fromAddr = "<" + from + ">";
    const std::string toAddr = "<" + email + ">";
    curl_slist* recipients = curl_slist_append(nullptr, toAddr.c_str());

    curl_easy_setopt(curl, CURLOPT_URL, url.c_str());
    curl_easy_setopt(curl, CURLOPT_MAIL_FROM, fromAddr.c_str());
    curl_easy_setopt(curl, CURLOPT_MAIL_RCPT, recipients);
    curl_easy_setopt(curl, CURLOPT_READFUNCTION, readCallback);
    curl_easy_setopt(curl, CURLOPT_READDATA, &payload);
    curl_easy_setopt(curl, CURLOPT_UPLOAD, 1L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT, 10L);

    const CURLcode rc = curl_easy_perform(curl);
    curl_slist_free_all(recipients);
    curl_easy_cleanup(curl);

    if (rc != CURLE_OK) {
        std::cerr << "[mail] Senden fehlgeschlagen: " << curl_easy_strerror(rc) << std::endl;
        return false;
    }
    std::cout << "[mail] Verifizierungsmail an " << email << " gesendet" << std::endl;
    return true;
}

static bool startVerification(DataService& ds, const std::string& username,
                              const std::string& email)
{
    const std::string token = randomHex(32);
    const int64_t expires = std::time(nullptr) + 24 * 60 * 60;
    ds.storeVerificationToken(username, sha256Hex(token), expires);

    const char* base = std::getenv("PUBLIC_URL");
    return sendVerificationEmail(email,
        std::string(base ? base : "http://localhost:8080") + "/verify?token=" + token);
}

//basic guard
class Cooldown {
    public:
        bool allow(const std::string& key, int seconds = 60) {
            std::lock_guard lock(mtx);
            const auto now = std::chrono::steady_clock::now();
            auto it = last.find(key);
            if (it != last.end() && now - it->second < std::chrono::seconds(seconds)) {
                return false;
            }
            last[key] = now;
            return true;
        }

    private:
        std::unordered_map<std::string, std::chrono::steady_clock::time_point> last;
        std::mutex mtx;
};

//only used during testing before adding the register option
static int addUser(DataService& ds, const std::string& user, const std::string& pw)
{
    auto hash = hashPassword(pw);
    if (!hash) {
        std::cerr << "hash\n";
        return 1;
    }
    if (!ds.createUser(user, "", *hash, true)) {
        std::cerr << "user exists: " << user << "\n";
        return 0;
    }
    std::cout << "user created " << user << "\n";
    return 0;
}

int main(int argc, char* argv[])
{
    if (sodium_init() < 0) {
        return 1;
    }

    curl_global_init(CURL_GLOBAL_DEFAULT);

    bool debug = false;
    for (int i = 1; i < argc; ++i) {
        if (std::string(argv[i]) == "--debug") debug = true;
    }

    DataService ds;
    ds.init();

    if (argc == 4 && std::string(argv[1]) == "adduser") {
        return addUser(ds, argv[2], argv[3]);
    }

    SessionStore sessions;
    Cooldown resendCooldown;
    crow::SimpleApp app;

    workspace::registerRoutes(app, sessions);

    //login in an existing user from password and username also checking if they verified their email
    CROW_ROUTE(app, "/api/login").methods(crow::HTTPMethod::Post)
    ([&](const crow::request& req) {
        auto body = crow::json::load(req.body);
        if (!body || !isString(body, "username") || !isString(body, "password")) {
            return crow::response(400);
        }
        const std::string user = body["username"].s();
        const std::string pw = body["password"].s();

        auto rec = ds.findUser(user);
        if (!rec || crypto_pwhash_str_verify(rec->passwordHash.c_str(), pw.c_str(), pw.size()) != 0) {
            return crow::response(401);
        }
        if (!rec->verified) {
            return crow::response(403);
        }

        crow::response res(204);
        res.add_header("Set-Cookie", sessionCookie(sessions.create(user)));
        return res;
    });

    //removes the session cookie for the user logging out
    CROW_ROUTE(app, "/api/logout").methods(crow::HTTPMethod::Post)
    ([&](const crow::request& req) {
        sessions.remove(getCookie(req, "session"));
        crow::response res(204);
        res.add_header("Set-Cookie", "session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
        return res;
    });

    //uses the session cookie stored by the users browser to retrieve profile data (only username)
    CROW_ROUTE(app, "/api/me")
    ([&](const crow::request& req) {
        auto user = sessions.get(getCookie(req, "session"));
        if (!user) {
            return crow::response(401);
        }
        crow::json::wvalue out;
        out["username"] = *user;
        crow::response res(200, out.dump());
        res.set_header("Content-Type", "application/json");
        return res;
    });

    //tries to register an account with a mail, username and pw, if credentials arent taken sends a verification email
    CROW_ROUTE(app, "/api/register").methods(crow::HTTPMethod::Post)
    ([&](const crow::request& req) {
        auto body = crow::json::load(req.body);
        if (!body || !isString(body, "username") || !isString(body, "email") ||
            !isString(body, "password")) {
            return crow::response(400);
        }
        const std::string user = body["username"].s();
        const std::string email = normalizeEmail(body["email"].s());
        const std::string pw = body["password"].s();
        if (!validUsername(user) || !validEmail(email) || !validPassword(pw)) {
            return crow::response(400);
        }

        auto hash = hashPassword(pw);
        if (!hash) {
            return crow::response(500);
        }
        if (!ds.createUser(user, email, *hash, false)) {
            return crow::response(409);
        }

        startVerification(ds, user, email);
        return crow::response(204);
    });

    //checks the received token against that produced for the account that is to verify
    CROW_ROUTE(app, "/api/verify-email").methods(crow::HTTPMethod::Post)
    ([&](const crow::request& req) {
        auto body = crow::json::load(req.body);
        if (!body || !isString(body, "token")) {
            return crow::response(400);
        }
        const std::string token = body["token"].s();
        if (!ds.consumeVerificationToken(sha256Hex(token))) {
            return crow::response(400);
        }
        return crow::response(204);
    });

    //does what it says
    CROW_ROUTE(app, "/api/resend-verification").methods(crow::HTTPMethod::Post)
    ([&](const crow::request& req) {
        auto body = crow::json::load(req.body);
        if (!body || !isString(body, "username")) {
            return crow::response(400);
        }
        const std::string user = body["username"].s();
        if (!resendCooldown.allow(user)) {
            return crow::response(429);
        }
        auto rec = ds.findUser(user);
        if (rec && !rec->verified && !rec->email.empty()) {
            startVerification(ds, user, rec->email);
        }
        return crow::response(204);
    });

    //this turned out to be less useful, only used for the debug flag that's only used to skip verification
    CROW_ROUTE(app, "/api/config")
    ([debug]() {
        crow::json::wvalue out;
        out["debug"] = debug;
        crow::response res(200, out.dump());
        res.set_header("Content-Type", "application/json");
        return res;
    });

    if (debug) {
        //verifies an account without sending an email
        CROW_ROUTE(app, "/api/debug/verify-email").methods(crow::HTTPMethod::Post)
        ([&](const crow::request& req) {
            auto body = crow::json::load(req.body);
            if (!body || !isString(body, "username")) {
                return crow::response(400);
            }
            const std::string user = body["username"].s();
            if (!ds.findUser(user)) {
                return crow::response(404);
            }
            ds.setVerified(user);
            return crow::response(204);
        });
    }

    CROW_ROUTE(app, "/")
    ([](const crow::request&, crow::response& res) {
        serveStatic("", res);
    });

    // <path> fits everything else (basically a "catch all" but the build in catch all has some weird caveats)
    CROW_ROUTE(app, "/<path>")
    ([](const crow::request&, crow::response& res, const std::string& path) {
        if (path.rfind("api/", 0) == 0) { // unbekannte API-Pfade bleiben 404
            res.code = 404;
            res.end();
            return;
        }
        serveStatic(path, res);
    });

    app.bindaddr("0.0.0.0")
        .port(8080)
        .multithreaded()
        .run();
}
