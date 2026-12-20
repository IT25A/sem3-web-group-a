#pragma once

#include <chrono>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>

#include <sodium.h>

class SessionStore {
public:
    static constexpr int LIFETIME_SECONDS = 60 * 60 * 24;

    std::string create(const std::string& username) {
        unsigned char raw[32];
        randombytes_buf(raw, sizeof raw);
        char hex[sizeof raw * 2 + 1];
        sodium_bin2hex(hex, sizeof hex, raw, sizeof raw);

        std::lock_guard lock(mtx);
        sessions[hex] = {username, Clock::now() + std::chrono::seconds(LIFETIME_SECONDS)};
        return hex;
    }

    std::optional<std::string> get(const std::string& token) {
        std::lock_guard lock(mtx);
        auto it = sessions.find(token);
        if (it == sessions.end()) {
            return std::nullopt;
        }
        if (it->second.expires < Clock::now()) {
            sessions.erase(it);
            return std::nullopt;
        }
        return it->second.username;
    }

    void remove(const std::string& token) {
        std::lock_guard lock(mtx);
        sessions.erase(token);
    }

private:
    using Clock = std::chrono::steady_clock;
    struct Entry {
        std::string username;
        Clock::time_point expires;
    };
    std::unordered_map<std::string, Entry> sessions;
    std::mutex mtx;
};
