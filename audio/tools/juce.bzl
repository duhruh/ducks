"""Generates and compiles C++ juce."""

def cc_juce_module(
        name,
        module,
        srcs = None,
        includes = None,
        textual_hdrs = None,
        **kwargs):
    """Generate C++ juce classes for various juce modules.

    Args:
        name (str): Name of the rule.
        module (str): The module to load.
        srcs (list, optional): Override source files list.
        includes (list, optional): Extra include directories.
        textual_hdrs (list, optional): Extra textual header files.
        **kwargs: rest of arguments, e.g., compatible_with and visibility
    """
    module_dir = "modules/" + module
    if srcs == None:
        srcs = [module_dir + "/" + module + ".cpp"]

    all_includes = ["modules", module_dir]
    if includes != None:
        all_includes.extend(includes)

    if textual_hdrs == None:
        textual_hdrs = native.glob(
            [
                module_dir + "/**/*.h",
                module_dir + "/**/*.hpp",
                module_dir + "/**/*.hh",
                module_dir + "/**/*.inc",
                module_dir + "/**/*.def",
                module_dir + "/**/*.c",
                module_dir + "/**/*.cc",
                module_dir + "/**/*.cpp",
            ],
            allow_empty = True,
            exclude = srcs,
        )

    native.cc_library(
        name = name,
        srcs = srcs,
        hdrs = [module_dir + "/" + module + ".h"],
        textual_hdrs = textual_hdrs,
        includes = all_includes,
        strip_include_prefix = "/modules/",
        **kwargs
    )
