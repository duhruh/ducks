"""Bazel rule for compiling Windows WDM/PortCls kernel-mode drivers (.sys)."""

load("@rules_cc//cc:action_names.bzl", "CPP_COMPILE_ACTION_NAME", "CPP_LINK_EXECUTABLE_ACTION_NAME")
load("@rules_cc//cc:find_cc_toolchain.bzl", "find_cc_toolchain")
load("@rules_cc//cc/common:cc_common.bzl", "cc_common")

def _find_include_dir(files, suffix):
    for f in files:
        p = f.path.replace("\\", "/")
        idx = p.find(suffix)
        if idx >= 0:
            return p[:idx + len(suffix)]
    return None

def _windows_kernel_driver_impl(ctx):
    cc_toolchain = find_cc_toolchain(ctx)
    feature_configuration = cc_common.configure_features(
        ctx = ctx,
        cc_toolchain = cc_toolchain,
        requested_features = ctx.features,
        unsupported_features = ctx.disabled_features,
    )

    cl_exe = cc_common.get_tool_for_action(
        feature_configuration = feature_configuration,
        action_name = CPP_COMPILE_ACTION_NAME,
    )
    link_exe = cc_common.get_tool_for_action(
        feature_configuration = feature_configuration,
        action_name = CPP_LINK_EXECUTABLE_ACTION_NAME,
    )

    compile_env = cc_common.get_environment_variables(
        feature_configuration = feature_configuration,
        action_name = CPP_COMPILE_ACTION_NAME,
        variables = cc_common.create_compile_variables(
            feature_configuration = feature_configuration,
            cc_toolchain = cc_toolchain,
        ),
    )
    link_env = cc_common.get_environment_variables(
        feature_configuration = feature_configuration,
        action_name = CPP_LINK_EXECUTABLE_ACTION_NAME,
        variables = cc_common.create_link_variables(
            feature_configuration = feature_configuration,
            cc_toolchain = cc_toolchain,
        ),
    )

    wdk_km_inc = _find_include_dir(ctx.files.wdk_headers, "/c/Include/10.0.26100.0/km")
    wdk_shared_inc = _find_include_dir(ctx.files.wdk_headers, "/c/Include/10.0.26100.0/shared")
    sdk_shared_inc = _find_include_dir(ctx.files.sdk_headers, "/c/Include/10.0.26100.0/shared")
    sdk_um_inc = _find_include_dir(ctx.files.sdk_headers, "/c/Include/10.0.26100.0/um")
    if not wdk_km_inc or not sdk_shared_inc:
        fail("Could not locate WDK/SDK include directories in wdk_headers/sdk_headers.")

    include_dirs = [
        ctx.label.package,
        wdk_km_inc,
        wdk_km_inc + "/crt",
        wdk_shared_inc if wdk_shared_inc else sdk_shared_inc,
        sdk_shared_inc,
        sdk_um_inc if sdk_um_inc else sdk_shared_inc,
    ]

    all_headers = ctx.files.hdrs + ctx.files.wdk_headers + ctx.files.sdk_headers
    obj_files = []

    for src in ctx.files.srcs:
        obj = ctx.actions.declare_file("{}_objs/{}.obj".format(ctx.label.name, src.basename[:-4] if src.basename.endswith(".cpp") else src.basename))
        args = ctx.actions.args()
        args.add("/nologo")
        args.add("/c")
        args.add("/kernel")
        args.add("/std:c++17")
        args.add("/EHs-c-")
        args.add("/GR-")
        args.add("/GS")
        args.add("/GF")
        args.add("/Gy")
        args.add("/Oi")
        args.add("/O2")
        args.add("/W4")
        args.add("/WX")
        args.add("/Zc:wchar_t")
        args.add("/Zc:inline")
        args.add("/d1nodatetime")
        args.add("/d1import_no_registry")
        args.add("/wd4201")
        args.add("/wd4214")
        args.add("/wd4127")
        args.add("/wd4324")
        args.add("/wd4996")
        args.add("/external:anglebrackets")
        args.add("/external:W0")
        args.add("/D_AMD64_")
        args.add("/DAMD64")
        args.add("/D_WIN64")
        args.add("/DWIN64")
        args.add("/D_WIN32_WINNT=0x0A00")
        args.add("/DWINVER=0x0A00")
        args.add("/DNTDDI_VERSION=0x0A000008")
        args.add("/DPOOL_NX_OPTIN=1")
        args.add("/DNDEBUG")
        args.add("/DUNICODE")
        args.add("/D_UNICODE")
        args.add("/Z7")
        for inc in include_dirs:
            args.add("/I" + inc)
        args.add("/Fo" + obj.path)
        args.add(src.path)

        ctx.actions.run(
            mnemonic = "KernelCompile",
            progress_message = "Compiling kernel source %s" % src.short_path,
            executable = cl_exe,
            arguments = [args],
            inputs = depset([src] + all_headers, transitive = [cc_toolchain.all_files]),
            outputs = [obj],
            env = compile_env,
            use_default_shell_env = True,
        )
        obj_files.append(obj)

    sys_out = ctx.outputs.sys_out
    pdb_out = ctx.outputs.pdb_out

    link_args = ctx.actions.args()
    link_args.add("/nologo")
    link_args.add("/DRIVER")
    link_args.add("/SUBSYSTEM:NATIVE")
    link_args.add("/ENTRY:GsDriverEntry")
    link_args.add("/NODEFAULTLIB")
    link_args.add("/INTEGRITYCHECK")
    link_args.add("/RELEASE")
    link_args.add("/OPT:REF")
    link_args.add("/OPT:ICF")
    link_args.add("/DYNAMICBASE")
    link_args.add("/NXCOMPAT")
    link_args.add("/MERGE:_TEXT=.text;_PAGE=PAGE")
    link_args.add("/DEBUG:FULL")
    link_args.add("/OUT:" + sys_out.path)
    link_args.add("/PDB:" + pdb_out.path)
    for obj in obj_files:
        link_args.add(obj.path)
    for lib in ctx.files.km_libs:
        link_args.add(lib.path)

    ctx.actions.run(
        mnemonic = "KernelLink",
        progress_message = "Linking kernel driver %s" % sys_out.short_path,
        executable = link_exe,
        arguments = [link_args],
        inputs = depset(obj_files + ctx.files.km_libs, transitive = [cc_toolchain.all_files]),
        outputs = [sys_out, pdb_out],
        env = link_env,
        use_default_shell_env = True,
    )

    return [
        DefaultInfo(files = depset([sys_out])),
        OutputGroupInfo(pdb = depset([pdb_out])),
    ]

windows_kernel_driver = rule(
    implementation = _windows_kernel_driver_impl,
    attrs = {
        "srcs": attr.label_list(allow_files = [".c", ".cc", ".cpp"]),
        "hdrs": attr.label_list(allow_files = [".h", ".hpp"]),
        "wdk_headers": attr.label(mandatory = True, allow_files = True),
        "sdk_headers": attr.label(mandatory = True, allow_files = True),
        "km_libs": attr.label(mandatory = True, allow_files = True),
        "sys_out": attr.output(mandatory = True),
        "pdb_out": attr.output(mandatory = True),
        "_cc_toolchain": attr.label(default = Label("@rules_cc//cc:current_cc_toolchain")),
    },
    toolchains = ["@rules_cc//cc:toolchain_type"],
    fragments = ["cpp"],
)
