load("@aspect_rules_js//js:defs.bzl", "js_binary")
load("@bazel_skylib//rules:common_settings.bzl", "BuildSettingInfo")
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

def _to_rlocation_path(ctx, file):
    if file.short_path.startswith("../"):
        return file.short_path[3:]
    return ctx.workspace_name + "/" + file.short_path

def _native_js_launcher_impl(ctx):
    is_windows = ctx.target_platform_has_constraint(
        ctx.attr._windows_constraint[platform_common.ConstraintValueInfo],
    )
    providers = []
    if RunEnvironmentInfo in ctx.attr.target:
        providers.append(ctx.attr.target[RunEnvironmentInfo])

    if not is_windows:
        out_exe = ctx.actions.declare_file("{}_/{}".format(ctx.label.name, ctx.label.name))
        ctx.actions.symlink(
            output = out_exe,
            target_file = ctx.attr.target[DefaultInfo].files_to_run.executable,
            is_executable = True,
        )
        return [
            DefaultInfo(
                executable = out_exe,
                files = depset([out_exe]),
                runfiles = ctx.attr.target[DefaultInfo].default_runfiles,
            ),
        ] + providers

    node_file = ctx.toolchains["@rules_nodejs//nodejs:toolchain_type"].nodeinfo.node
    out_exe = ctx.actions.declare_file("{}_/{}.exe".format(ctx.label.name, ctx.label.name))
    cfg_file = ctx.actions.declare_file("{}_/{}.exe.launch.cfg".format(ctx.label.name, ctx.label.name))

    ctx.actions.symlink(
        output = out_exe,
        target_file = ctx.executable.launcher,
        is_executable = True,
    )

    lines = [
        "WORKSPACE=" + ctx.workspace_name,
        "NODE=" + _to_rlocation_path(ctx, node_file),
        "ENTRY_POINT=" + _to_rlocation_path(ctx, ctx.file.entry_point),
    ]
    if ctx.attr.chdir:
        lines.append("CHDIR=" + ctx.attr.chdir)

    node_opts = list(ctx.attr.node_options)
    if ctx.attr.preserve_symlinks_main and "--preserve-symlinks-main" not in node_opts:
        node_opts.append("--preserve-symlinks-main")
    for opt in node_opts:
        lines.append("NODE_OPT=" + opt)

    if RunEnvironmentInfo in ctx.attr.target:
        env = ctx.attr.target[RunEnvironmentInfo].environment
        for key in sorted(env.keys()):
            lines.append("ENV={}={}".format(key, env[key]))

    for arg in ctx.attr.fixed_args:
        lines.append("ARG=" + arg)

    ctx.actions.write(
        output = cfg_file,
        content = "\n".join(lines) + "\n",
    )

    runfiles = ctx.attr.target[DefaultInfo].default_runfiles.merge(
        ctx.runfiles(files = [cfg_file, node_file]),
    )
    return [
        DefaultInfo(
            executable = out_exe,
            files = depset([out_exe, cfg_file]),
            runfiles = runfiles,
        ),
    ] + providers

_native_js_launcher = rule(
    implementation = _native_js_launcher_impl,
    attrs = {
        "target": attr.label(
            mandatory = True,
            executable = True,
            cfg = "target",
        ),
        "entry_point": attr.label(
            mandatory = True,
            allow_single_file = True,
        ),
        "chdir": attr.string(default = ""),
        "preserve_symlinks_main": attr.bool(default = True),
        "node_options": attr.string_list(default = []),
        "fixed_args": attr.string_list(default = []),
        "launcher": attr.label(
            executable = True,
            cfg = "target",
        ),
        "_windows_constraint": attr.label(default = "@platforms//os:windows"),
    },
    executable = True,
    toolchains = ["@rules_nodejs//nodejs:toolchain_type"],
)

def native_js_binary(
        name,
        entry_point,
        data = [],
        args = [],
        chdir = "",
        env = {},
        no_copy_to_bin = [],
        node_options = [],
        fixed_args = [],
        preserve_symlinks_main = True,
        visibility = None,
        **kwargs):
    """Wraps js_binary with a native Windows launcher executable to avoid cmd.exe batch Ctrl+C traps."""
    js_target = "_" + name + "_js"
    js_binary(
        name = js_target,
        entry_point = entry_point,
        data = data,
        chdir = chdir,
        env = env,
        no_copy_to_bin = no_copy_to_bin,
        node_options = node_options,
        fixed_args = fixed_args,
        preserve_symlinks_main = preserve_symlinks_main,
        visibility = ["//visibility:private"],
        **kwargs
    )

    _native_js_launcher(
        name = name,
        target = ":" + js_target,
        entry_point = entry_point,
        chdir = chdir,
        args = args,
        node_options = node_options,
        fixed_args = fixed_args,
        preserve_symlinks_main = preserve_symlinks_main,
        launcher = select({
            "@platforms//os:windows": "//tools:js_launcher",
            "//conditions:default": None,
        }),
        visibility = visibility,
    )

def _vite_env_file_impl(ctx):
    entries = []
    for target, env_name in ctx.attr.vars.items():
        value = target[BuildSettingInfo].value
        if value:
            entries.append((env_name, value))
    lines = ["{}={}".format(k, v) for k, v in sorted(entries)]
    content = ("\n".join(lines) + "\n") if lines else ""
    ctx.actions.write(output = ctx.outputs.out, content = content)
    return [DefaultInfo(files = depset([ctx.outputs.out]))]

vite_env_file = rule(
    implementation = _vite_env_file_impl,
    attrs = {
        "out": attr.output(mandatory = True),
        "vars": attr.label_keyed_string_dict(
            mandatory = True,
            providers = [BuildSettingInfo],
        ),
    },
)
