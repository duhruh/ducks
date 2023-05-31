#ifndef DUCKS_UTILS_H
#define DUCKS_UTILS_H

#define UNUSED(x) (void)x;
#include <memory>
#include <string>
#include <stdexcept>
#include <vector>
// #include <sstream>
// #include <iostream>

// #include <juce_core/juce_core.h>

namespace ducks
{
    template <typename... Args>
    std::string string_format(const std::string &format, Args... args)
    {
        int size_s = std::snprintf(nullptr, 0, format.c_str(), args...) + 1; // Extra space for '\0'
        if (size_s <= 0)
        {
            throw std::runtime_error("Error during formatting.");
        }
        auto size = static_cast<size_t>(size_s);
        auto buf = std::make_unique<char[]>(size);
        std::snprintf(buf.get(), size, format.c_str(), args...);
        return std::string(buf.get(), buf.get() + size - 1); // We don't want the '\0' inside
    }

    // std::vector<std::string> cust_string_split(std::string input, char deliminator)
    // {
    //     std::vector<std::string> strings;

    //     std::string part;
    //     std::istringstream iinput(input);
    //     while(std::getline(iinput, part, deliminator))
    //     {
    //         strings.push_back(part);
    //     }
    //     return strings;
    // }

        // std::vector<std::string> out;
        // size_t start;
        // size_t end = 0;

        // while ((start = str.find_first_not_of(delim, end)) != std::string::npos)
        // {
        //     end = str.find(delim, start);
        //     out.push_back(str.substr(start, end - start));
        // }
        // return out;
    

    // class MainArgs {
    //     public:
    //         int argc;
    //         char* argv[];
    // };

    // char** mainArgsFromJuce(juce::StringArray args)
    // {
    //     char *argv[args.size()+1];
    //     juce::File pathToMyExecutable = juce::File::getSpecialLocation(juce::File::SpecialLocationType::currentExecutableFile);
    //     argv[0] = (char*)pathToMyExecutable.getFullPathName().toStdString().c_str();
    //     for(int i = 0; i < args.size(); i++)
    //     {
    //         argv[i+1] = (char*)args[i].toStdString().c_str();
    //     }

    //     return argv;
    // }
} // namespace ducks
#endif