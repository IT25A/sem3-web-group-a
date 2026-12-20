#include "DataService.h"

#include <cstdio>
#include <cstdlib>
#include <ctime>

//uses mysql and the xdev api
namespace {

std::string jsonEscape(const std::string& s) {
    std::string out;
    for (char c : s) {
        switch (c) {
            case '"':  out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            default:
                if (static_cast<unsigned char>(c) < 0x20) {
                    char buf[7];
                    std::snprintf(buf, sizeof buf, "\\u%04x", static_cast<unsigned char>(c));
                    out += buf;
                } else {
                    out += c;
                }
        }
    }
    return out;
}

//environment variable helper
std::string env(const char* name, const char* fallback) {
    const char* value = std::getenv(name);
    return value ? value : fallback;
}

}

DataService::DataService()
    : session(
            env("DB_HOST", "localhost"),
            33060,
            env("DB_USER", "root"),
            env("DB_PASSWORD", "").c_str()
        ),
        schema(session.getSchema("draft-space")),
        users(schema.getCollection("users")),
        tokens(schema.getCollection("email_tokens")),
        files(schema.getCollection("files"))
{}

void DataService::init() {
    users = schema.createCollection("users", true);
    tokens = schema.createCollection("email_tokens", true);
    files = schema.createCollection("files", true);

    try {
        users.createIndex("username_unique",
            R"json({"fields": [{"field": "$.username", "type": "TEXT(32)", "required": true}],
                    "unique": true})json");
    } catch (const mysqlx::Error&) {}
}

std::optional<UserRecord> DataService::findUser(const std::string& username)
{
    std::lock_guard lock(mtx);
    auto doc = users.find("username = :u").limit(1).bind("u", username).execute().fetchOne();
    if (doc.isNull()) {
        return std::nullopt;
    }

    mysqlx::string hash = doc["passwordHash"];
    std::string email;
    if (doc.hasField("email")) {
        mysqlx::string e = doc["email"];
        email = std::string(e);
    }

    bool verified = !doc.hasField("verified") || static_cast<bool>(doc["verified"]);

    return UserRecord{std::string(hash), email, verified};
}

bool DataService::createUser(const std::string& username, const std::string& email,
                             const std::string& passwordHash, bool verified)
{
    std::lock_guard lock(mtx);
    if (!users.find("username = :u").bind("u", username).execute().fetchOne().isNull()) {
        return false;
    }
    if (!email.empty() &&
        !users.find("email = :e").bind("e", email).execute().fetchOne().isNull()) {
        return false;
    }
    users.add("{\"username\": \"" + jsonEscape(username) +
              "\", \"email\": \"" + jsonEscape(email) +
              "\", \"passwordHash\": \"" + jsonEscape(passwordHash) +
              "\", \"verified\": " + (verified ? "true" : "false") + "}").execute();
    return true;
}

void DataService::setVerified(const std::string& username)
{
    std::lock_guard lock(mtx);
    users.modify("username = :u").set("verified", true).bind("u", username).execute();
}

void DataService::storeVerificationToken(const std::string& username,
                                         const std::string& tokenHash, int64_t expires)
{
    std::lock_guard lock(mtx);
    tokens.remove("username = :u").bind("u", username).execute();
    tokens.add("{\"username\": \"" + jsonEscape(username) +
               "\", \"tokenHash\": \"" + tokenHash +
               "\", \"expires\": " + std::to_string(expires) + "}").execute();
}

bool DataService::consumeVerificationToken(const std::string& tokenHash)
{
    std::lock_guard lock(mtx);
    auto doc = tokens.find("tokenHash = :h AND expires > :now")
        .limit(1)
        .bind("h", tokenHash)
        .bind("now", static_cast<int64_t>(std::time(nullptr)))
        .execute().fetchOne();
    if (doc.isNull()) {
        return false;
    }
    mysqlx::string username = doc["username"];
    users.modify("username = :u").set("verified", true).bind("u", username).execute();
    tokens.remove("tokenHash = :h").bind("h", tokenHash).execute();
    return true;
}
