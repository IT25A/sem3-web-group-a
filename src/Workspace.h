#pragma once

#include <algorithm>
#include <cctype>
#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <optional>
#include <string>
#include <vector>

#include <crow.h>
#include <sodium.h>

#include "SessionStore.h"

namespace workspace {

namespace fs = std::filesystem;

constexpr std::uint64_t MAX_FILE_SIZE = 512ull * 1024 * 1024;
constexpr std::uint64_t MAX_DOWNLOAD_CHUNK = 4ull * 1024 * 1024;
constexpr std::size_t MAX_DEPTH = 16;

inline std::mutex& fsMutex()
{
    static std::mutex m;
    return m;
}

inline fs::path baseDir()
{
    const char* dir = std::getenv("WORKSPACE_DIR");
    return fs::path(dir ? dir : "data/workspaces");
}

inline std::string readCookie(const crow::request& req, const std::string& name)
{
    const std::string header = req.get_header_value("Cookie");
    const std::string key = name + "=";
    std::size_t pos = 0;
    while (pos < header.size()) {
        std::size_t end = header.find(';', pos);
        if (end == std::string::npos) end = header.size();
        std::string part = header.substr(pos, end - pos);
        part.erase(0, part.find_first_not_of(' '));
        if (part.rfind(key, 0) == 0) return part.substr(key.size());
        pos = end + 1;
    }
    return "";
}

inline bool validName(const std::string& n)
{
    if (n.empty() || n.size() > 255 || n[0] == '.') return false;
    for (unsigned char c : n) {
        if (c < 0x20 || c == 0x7F || c == '/' || c == '\\') return false;
    }
    return true;
}

inline std::optional<std::vector<std::string>> parsePath(const std::string& s)
{
    std::vector<std::string> parts;
    if (s.empty()) return parts;
    if (s.size() > 1024) return std::nullopt;

    std::size_t start = 0;
    while (true) {
        const std::size_t slash = s.find('/', start);
        const std::string part = s.substr(start, slash == std::string::npos ? std::string::npos : slash - start);
        if (!validName(part)) return std::nullopt;
        parts.push_back(part);
        if (slash == std::string::npos) break;
        start = slash + 1;
    }
    if (parts.size() > MAX_DEPTH) return std::nullopt;
    return parts;
}

inline std::string joinParts(const std::vector<std::string>& parts)
{
    std::string s;
    for (const auto& p : parts) {
        if (!s.empty()) s += '/';
        s += p;
    }
    return s;
}

inline fs::path resolve(const std::string& user, const std::vector<std::string>& parts)
{
    fs::path p = baseDir() / ("u_" + user);
    std::error_code ec;
    fs::create_directories(p, ec);
    for (const auto& part : parts) p /= part;
    return p;
}

inline std::optional<std::uint64_t> parseU64(const char* s)
{
    if (!s || !*s) return std::nullopt;
    std::uint64_t v = 0;
    for (const char* p = s; *p; ++p) {
        if (*p < '0' || *p > '9') return std::nullopt;
        const std::uint64_t digit = static_cast<std::uint64_t>(*p - '0');
        if (v > (UINT64_MAX - digit) / 10) return std::nullopt;
        v = v * 10 + digit;
    }
    return v;
}

inline std::string partName(const std::string& joinedPath)
{
    unsigned char out[crypto_hash_sha256_BYTES];
    crypto_hash_sha256(out, reinterpret_cast<const unsigned char*>(joinedPath.data()), joinedPath.size());
    char hex[sizeof out * 2 + 1];
    sodium_bin2hex(hex, sizeof hex, out, sizeof out);
    return std::string(hex) + ".part";
}

inline std::string percentEncode(const std::string& s)
{
    static const char* hex = "0123456789ABCDEF";
    std::string out;
    for (unsigned char c : s) {
        if (std::isalnum(c) || c == '-' || c == '_' || c == '.') {
            out += static_cast<char>(c);
        } else {
            out += '%';
            out += hex[c >> 4];
            out += hex[c & 15];
        }
    }
    return out;
}

inline crow::response json(int code, const crow::json::wvalue& body)
{
    crow::response res(code, body.dump());
    res.set_header("Content-Type", "application/json");
    return res;
}

inline void registerRoutes(crow::SimpleApp& app, SessionStore& sessions)
{
    CROW_ROUTE(app, "/api/fs/list")
    ([&sessions](const crow::request& req) {
        auto user = sessions.get(readCookie(req, "session"));
        if (!user) return crow::response(401);

        const char* p = req.url_params.get("path");
        auto parts = parsePath(p ? p : "");
        if (!parts) return crow::response(400);

        const fs::path dir = resolve(*user, *parts);
        std::error_code ec;
        if (!fs::is_directory(dir, ec)) return crow::response(404);

        struct Item {
            std::string name;
            bool isDir;
            std::uint64_t size;
        };
        std::vector<Item> items;
        for (const auto& entry : fs::directory_iterator(dir, ec)) {
            const std::string name = entry.path().filename().string();
            if (name.empty() || name[0] == '.') continue;

            std::error_code e2;
            const bool isDir = entry.is_directory(e2);
            if (!isDir && !entry.is_regular_file(e2)) continue;

            std::uint64_t size = 0;
            if (!isDir) {
                size = entry.file_size(e2);
                if (e2) size = 0;
            }
            items.push_back({name, isDir, size});
        }
        std::sort(items.begin(), items.end(), [](const Item& a, const Item& b) {
            return a.isDir != b.isDir ? a.isDir : a.name < b.name;
        });

        crow::json::wvalue out;
        out["path"] = joinParts(*parts);
        for (std::size_t i = 0; i < items.size(); ++i) {
            const auto idx = static_cast<unsigned>(i);
            out["entries"][idx]["name"] = items[i].name;
            out["entries"][idx]["type"] = items[i].isDir ? "dir" : "file";
            out["entries"][idx]["size"] = items[i].size;
        }
        return json(200, out);
    });

    CROW_ROUTE(app, "/api/fs/mkdir").methods(crow::HTTPMethod::Post)
    ([&sessions](const crow::request& req) {
        auto user = sessions.get(readCookie(req, "session"));
        if (!user) return crow::response(401);

        auto body = crow::json::load(req.body);
        if (!body || !body.has("path") || body["path"].t() != crow::json::type::String) {
            return crow::response(400);
        }
        auto parts = parsePath(body["path"].s());
        if (!parts || parts->empty()) return crow::response(400);

        const fs::path target = resolve(*user, *parts);
        std::lock_guard lock(fsMutex());
        std::error_code ec;
        if (fs::exists(target, ec)) return crow::response(409);
        if (!fs::is_directory(target.parent_path(), ec)) return crow::response(404);
        if (!fs::create_directory(target, ec)) return crow::response(500);
        return crow::response(204);
    });

    CROW_ROUTE(app, "/api/fs/entry").methods(crow::HTTPMethod::Delete)
    ([&sessions](const crow::request& req) {
        auto user = sessions.get(readCookie(req, "session"));
        if (!user) return crow::response(401);

        const char* p = req.url_params.get("path");
        auto parts = parsePath(p ? p : "");
        if (!parts || parts->empty()) return crow::response(400);

        const fs::path target = resolve(*user, *parts);
        std::lock_guard lock(fsMutex());
        std::error_code ec;
        if (!fs::exists(target, ec)) return crow::response(404);
        fs::remove_all(target, ec);
        if (ec) return crow::response(500);
        return crow::response(204);
    });

    // Antwort: {"received": n, "done": bool}.
    // Bei falschem Offset {"received": n}.
    CROW_ROUTE(app, "/api/fs/upload").methods(crow::HTTPMethod::Put)
    ([&sessions](const crow::request& req) {
        auto user = sessions.get(readCookie(req, "session"));
        if (!user) return crow::response(401);

        const char* p = req.url_params.get("path");
        auto parts = parsePath(p ? p : "");
        auto offset = parseU64(req.url_params.get("offset"));
        auto total = parseU64(req.url_params.get("total"));
        if (!parts || parts->empty() || !offset || !total) return crow::response(400);
        if (*total > MAX_FILE_SIZE) return crow::response(413);

        const std::uint64_t chunkLen = req.body.size();
        if (*offset > *total || chunkLen > *total - *offset) return crow::response(400);

        const fs::path target = resolve(*user, *parts);
        const fs::path partDir = resolve(*user, {}) / ".uploads";
        const fs::path part = partDir / partName(joinParts(*parts));

        std::lock_guard lock(fsMutex());
        std::error_code ec;
        if (!fs::is_directory(target.parent_path(), ec)) return crow::response(404);
        if (fs::is_directory(target, ec)) return crow::response(409);
        fs::create_directories(partDir, ec);

        std::uint64_t existing = 0;
        if (fs::exists(part, ec)) {
            existing = fs::file_size(part, ec);
            if (ec) existing = 0;
        }
        if (*offset != 0 && *offset != existing) {
            crow::json::wvalue out;
            out["received"] = existing;
            return json(409, out);
        }

        {
            const auto mode = std::ios::binary | (*offset == 0 ? std::ios::trunc : std::ios::app);
            std::ofstream file(part, mode);
            file.write(req.body.data(), static_cast<std::streamsize>(req.body.size()));
            file.close();
            if (!file) return crow::response(500);
        }

        const std::uint64_t received = *offset + chunkLen;
        bool done = false;
        if (received == *total) {
            fs::rename(part, target, ec);
            if (ec) return crow::response(500);
            done = true;
        }

        crow::json::wvalue out;
        out["received"] = received;
        out["done"] = done;
        return json(200, out);
    });

    CROW_ROUTE(app, "/api/fs/download")
    ([&sessions](const crow::request& req, crow::response& res) {
        auto fail = [&res](int code) {
            res.code = code;
            res.end();
        };

        auto user = sessions.get(readCookie(req, "session"));
        if (!user) return fail(401);

        const char* p = req.url_params.get("path");
        auto parts = parsePath(p ? p : "");
        if (!parts || parts->empty()) return fail(400);

        const fs::path target = resolve(*user, *parts);
        std::error_code ec;
        if (!fs::is_regular_file(target, ec)) return fail(404);
        const std::uint64_t size = fs::file_size(target, ec);
        if (ec) return fail(500);

        const std::string range = req.get_header_value("Range");
        res.set_header("Accept-Ranges", "bytes");

        if (range.empty()) {
            res.set_static_file_info_unsafe(target.string());
            res.set_header("Content-Type", "application/octet-stream");
            res.set_header("Content-Disposition",
                           "attachment; filename*=UTF-8''" + percentEncode(parts->back()));
            res.end();
            return;
        }

        // "bytes=start-end" und "bytes=start-"
        auto invalidRange = [&]() {
            res.set_header("Content-Range", "bytes */" + std::to_string(size));
            fail(416);
        };
        if (range.rfind("bytes=", 0) != 0) return invalidRange();
        const std::string spec = range.substr(6);
        const std::size_t dash = spec.find('-');
        if (dash == std::string::npos || spec.find(',') != std::string::npos) return invalidRange();

        const auto start = parseU64(spec.substr(0, dash).c_str());
        if (!start || *start >= size) return invalidRange();

        std::uint64_t end = size - 1;
        const std::string endStr = spec.substr(dash + 1);
        if (!endStr.empty()) {
            const auto e = parseU64(endStr.c_str());
            if (!e || *e < *start) return invalidRange();
            end = std::min(*e, size - 1);
        }
        end = std::min(end, *start + MAX_DOWNLOAD_CHUNK - 1);

        std::ifstream file(target, std::ios::binary);
        file.seekg(static_cast<std::streamoff>(*start));
        std::string data(static_cast<std::size_t>(end - *start + 1), '\0');
        file.read(data.data(), static_cast<std::streamsize>(data.size()));
        data.resize(static_cast<std::size_t>(file.gcount()));
        if (data.empty()) return invalidRange();

        end = *start + data.size() - 1;
        res.code = 206;
        res.body = std::move(data);
        res.set_header("Content-Type", "application/octet-stream");
        res.set_header("Content-Range",
                       "bytes " + std::to_string(*start) + "-" + std::to_string(end) + "/" + std::to_string(size));
        res.end();
    });
}

} // namespace workspace
