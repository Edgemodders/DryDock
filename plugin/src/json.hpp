// Reads single values from the flat JSON objects our own host sends. Not a general JSON parser.
#pragma once
#include <cstdlib>
#include <string>

namespace drydock::json {
inline size_t After(const std::string& json, const char* key) {
    const std::string needle = std::string("\"") + key + "\":";
    const size_t at = json.find(needle);
    return at == std::string::npos ? at : at + needle.size();
}
inline double Number(const std::string& json, const char* key, double fallback = 0) {
    const size_t at = After(json, key);
    if (at == std::string::npos) return fallback;
    char* end = nullptr;
    const double v = std::strtod(json.c_str() + at, &end);
    return end == json.c_str() + at ? fallback : v;
}
inline bool Bool(const std::string& json, const char* key, bool fallback = false) {
    const size_t at = After(json, key);
    return at == std::string::npos ? fallback : json.compare(at, 4, "true") == 0;
}
inline std::string String(const std::string& json, const char* key) {
    size_t at = After(json, key);
    if (at == std::string::npos || at >= json.size() || json[at] != '"') return {};
    const size_t end = json.find('"', ++at);
    return end == std::string::npos ? std::string{} : json.substr(at, end - at);
}
} // namespace drydock::json
