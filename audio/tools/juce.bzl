"""Generates and compiles C++ juce."""

def cc_juce_module(
    name, 
    module, 
    **kwargs):
    """Generate C++ juce classes for various juce modules.

    Args:
        name (str): Name of the rule.
        module (str): The module to load.
        **kwargs: rest of arguments, e.g., compatible_with and visibility
    """
    srcs = ["modules/"+module+"/"+module+".cpp"]
    if "srcs" in kwargs:
        srcs = kwargs['srcs']
        kwargs.pop('srcs', None)
        
    native.cc_library(
        name = name,
        srcs = srcs,
        hdrs = ["modules/"+module+"/"+module+".h"],
        includes = ["modules/"+module],
        strip_include_prefix = "/modules/",
        **kwargs
    )