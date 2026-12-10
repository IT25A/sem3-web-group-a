#include <iostream>
#include <filesystem>
#include <vector>

#include <crow.h>
#include <http_response.h>
#include <query_string.h>

using namespace std;

namespace fs = std::filesystem;

const auto src = fs::current_path().string();

int main()
{
    crow::SimpleApp app;

    CROW_ROUTE(app, "/FuelCalc")
    ([](crow::request &req, crow::response &res) {
		cout << src << endl;
        res.set_static_file_info("dist/index.html", "text/html");
        res.end();
    });

    app.static_file("/main.js", "dist/main.js");

    app.bindaddr("0.0.0.0")
        .port(8080)
        .multithreaded()
        .run();
}

static void directories(const std::string& path) {
    vector<fs::directory_entry> entries;
    vector<fs::directory_entry> files;

    entries.emplace_back(path);

    while (!entries.empty()) {
        auto entry = entries.back();
        entries.pop_back();
        for (const auto& elem : fs::directory_iterator(entry.path())) {
            if (elem.is_directory()) {
                entries.push_back(elem);
            } else if (elem.is_regular_file()) {
                files.push_back(elem);
            }
        }
    }

}