#pragma once

#include <mysqlx/xdevapi.h>

class DataService {
public:
    DataService();

    void init();
    mysqlx::Collection& getCollection();

private:
    mysqlx::Session session;
    mysqlx::Schema schema;
    mysqlx::Collection collection;
};