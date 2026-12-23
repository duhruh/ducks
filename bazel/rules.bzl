load("@bazel_skylib//rules:copy_file.bzl", "copy_file")
load("@rules_cc//cc:defs.bzl", "cc_binary", "cc_import")
load("@rules_cc//cc:find_cc_toolchain.bzl", "find_cc_toolchain", "use_cc_toolchain")

def _windows_def_to_import_lib_impl(ctx):
    cc_toolchain = find_cc_toolchain(ctx)
    lib_exe = cc_toolchain.ar_executable
    def_file = ctx.file.def_file
    out_lib = ctx.actions.declare_file(ctx.attr.name + ".lib")
    out_exp = ctx.actions.declare_file(ctx.attr.name + ".exp")

    args = ctx.actions.args()
    args.add("/NOLOGO")
    args.add("/DEF:" + def_file.path)
    args.add("/MACHINE:" + ctx.attr.machine)
    args.add("/OUT:" + out_lib.path)

    ctx.actions.run(
        executable = lib_exe,
        arguments = [args],
        inputs = depset([def_file], transitive = [cc_toolchain.all_files]),
        outputs = [out_lib, out_exp],
        mnemonic = "WindowsImportLib",
        progress_message = "Generating Windows import library %s" % out_lib.short_path,
    )

    return [
        DefaultInfo(files = depset([out_lib])),
    ]

windows_def_to_import_lib = rule(
    implementation = _windows_def_to_import_lib_impl,
    attrs = {
        "def_file": attr.label(
            allow_single_file = [".def"],
            mandatory = True,
        ),
        "machine": attr.string(
            default = "X64",
        ),
        "_cc_toolchain": attr.label(
            default = Label("@rules_cc//cc:current_cc_toolchain"),
        ),
    },
    toolchains = use_cc_toolchain(),
    fragments = ["cpp"],
)

def node_api_import_lib(name, def_file, visibility = None):
    """Generates a Windows import library (.lib) from a Node-API .def file."""
    windows_def_to_import_lib(
        name = name + "_gen",
        def_file = def_file,
        target_compatible_with = ["@platforms//os:windows"],
        visibility = ["//visibility:private"],
    )

    cc_import(
        name = name,
        interface_library = ":" + name + "_gen",
        system_provided = True,
        target_compatible_with = ["@platforms//os:windows"],
        visibility = visibility,
    )

def node_native_module(
        name,
        srcs,
        hdrs = [],
        deps = [],
        copts = [],
        linkopts = [],
        defines = [],
        visibility = None,
        **kwargs):
    """Builds a cross-platform Node.js / Electron N-API native addon (.node)."""
    bin_win = name + ".dll"
    bin_posix = name + ".so"

    cc_binary(
        name = bin_win,
        srcs = srcs + hdrs,
        copts = copts,
        defines = defines,
        linkopts = linkopts + [
            "/DELAYLOAD:node.exe",
            "delayimp.lib",
        ],
        linkshared = 1,
        target_compatible_with = ["@platforms//os:windows"],
        visibility = ["//visibility:private"],
        deps = deps,
        **kwargs
    )

    cc_binary(
        name = bin_posix,
        srcs = srcs + hdrs,
        copts = copts,
        defines = defines,
        linkopts = linkopts,
        linkshared = 1,
        target_compatible_with = select({
            "@platforms//os:windows": ["@platforms//:incompatible"],
            "//conditions:default": [],
        }),
        visibility = ["//visibility:private"],
        deps = deps,
        **kwargs
    )

    copy_file(
        name = name + "_node",
        src = select({
            "@platforms//os:windows": ":" + bin_win,
            "//conditions:default": ":" + bin_posix,
        }),
        out = name + ".node",
        visibility = visibility or ["//visibility:public"],
    )
