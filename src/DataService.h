#pragma once

#include <mutex>
#include <optional>
#include <string>

#include <mysqlx/xdevapi.h>

struct UserRecord {
    std::string passwordHash;
    std::string email;
    bool verified;
};

class DataService {
public:
    DataService();

    void init();

    std::optional<UserRecord> findUser(const std::string& username);
    bool createUser(const std::string& username, const std::string& email,
                    const std::string& passwordHash, bool verified);
    void setVerified(const std::string& username);

    void storeVerificationToken(const std::string& username,
                                const std::string& tokenHash, int64_t expires);
    bool consumeVerificationToken(const std::string& tokenHash);

private:
    mysqlx::Session session;
    mysqlx::Schema schema;
    mysqlx::Collection users;
    mysqlx::Collection tokens;
    mysqlx::Collection files;
    std::mutex mtx; // mysqlx::Session apparently not thread safe
};
