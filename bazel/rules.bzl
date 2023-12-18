def node_native_module(
        name,
        srcs,
        hdrs,
        **kwargs):
    native.cc_binary(
        name = name + ".so",
        srcs = srcs + hdrs,
        # hdrs = hdrs,
        linkshared = 1,
        **kwargs
    )

    native.genrule(
        name = name + "_node",
        srcs = [":" + name + ".so"],
        outs = [name + ".node"],
        cmd = "cp -f $< $@",
        visibility = ["//visibility:private"],
    )
