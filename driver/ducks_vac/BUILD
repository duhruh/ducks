load("@rules_cc//cc:defs.bzl", "cc_binary")
load("@rules_python//python:defs.bzl", "py_binary", "py_test")
load("//bazel:vm_test.bzl", "windows_vm_test")
load(":driver.bzl", "windows_kernel_driver")

package(
    default_visibility = ["//visibility:public"],
)

WIN_ONLY = ["@platforms//os:windows"]

windows_kernel_driver(
    name = "ducks_vac_driver",
    srcs = [
        "adapter.cpp",
        "driver.cpp",
        "miniport_topology.cpp",
        "miniport_wavert.cpp",
    ],
    hdrs = [
        "endpoints.h",
        "shared_ring.h",
    ],
    km_libs = "@windows_wdk_x64//:km_libs",
    pdb_out = "ducks_vac.pdb",
    sdk_headers = "@windows_sdk_cpp//:sdk_headers",
    sys_out = "ducks_vac.sys",
    target_compatible_with = WIN_ONLY,
    wdk_headers = "@windows_wdk_x64//:km_headers",
)

py_binary(
    name = "stamp_inf",
    srcs = ["stamp_inf.py"],
    legacy_create_init = 0,
)

genrule(
    name = "ducks_vac_inf",
    srcs = [
        "ducks_vac.inf",
        "//ui:package_json",
    ],
    outs = ["ducks_vac.out.inf"],
    cmd = "$(location :stamp_inf) --template $(location ducks_vac.inf) --package-json $(location //ui:package_json) --out $@",
    target_compatible_with = WIN_ONLY,
    tools = [":stamp_inf"],
)

# Expose canonical filename `ducks_vac.inf` via copy? No, genrule out cannot collide with source `ducks_vac.inf`.
# Keep stamped INF under `out/ducks_vac.inf` so InfVerif / Inf2Cat / makecab always see exact name `ducks_vac.inf`.
genrule(
    name = "ducks_vac_inf_staged",
    srcs = [":ducks_vac_inf"],
    outs = ["staged/ducks_vac.inf"],
    cmd = "cp $(location :ducks_vac_inf) $@",
    target_compatible_with = WIN_ONLY,
)

py_test(
    name = "infverif_test",
    srcs = ["infverif_test.py"],
    data = [
        ":ducks_vac_inf_staged",
        "@windows_wdk_x64//:infverif",
        "@windows_wdk_x64//:infverif_files",
    ],
    legacy_create_init = 0,
    target_compatible_with = WIN_ONLY,
)

py_binary(
    name = "build_cat",
    srcs = ["build_cat.py"],
    legacy_create_init = 0,
)

genrule(
    name = "ducks_vac_cat",
    srcs = [
        ":ducks_vac_driver",
        ":ducks_vac_inf_staged",
    ],
    outs = ["ducks_vac.cat"],
    cmd = "$(location :build_cat) --inf2cat $(location @windows_wdk_x64//:inf2cat) --sys $(location :ducks_vac_driver) --inf $(location :ducks_vac_inf_staged) --out $@",
    target_compatible_with = WIN_ONLY,
    tools = [
        ":build_cat",
        "@windows_wdk_x64//:inf2cat",
        "@windows_wdk_x64//:inf2cat_files",
    ],
)

py_binary(
    name = "build_cab",
    srcs = ["build_cab.py"],
    legacy_create_init = 0,
)

filegroup(
    name = "ducks_vac_pdb",
    srcs = [":ducks_vac_driver"],
    output_group = "pdb",
    target_compatible_with = WIN_ONLY,
)

genrule(
    name = "partner_center_cab",
    srcs = [
        "ducks_vac.ddf",
        ":ducks_vac_driver",
        ":ducks_vac_inf_staged",
        ":ducks_vac_pdb",
    ],
    outs = ["ducks_vac_submission.cab"],
    cmd = "$(location :build_cab) --ddf $(location ducks_vac.ddf) --sys $(location :ducks_vac_driver) --inf $(location :ducks_vac_inf_staged) --pdb $(location :ducks_vac_pdb) --out $@",
    target_compatible_with = WIN_ONLY,
    tools = [":build_cab"],
)

filegroup(
    name = "package",
    srcs = [
        ":ducks_vac_cat",
        ":ducks_vac_driver",
        ":ducks_vac_inf_staged",
        ":ducks_vac_pdb",
        ":partner_center_cab",
    ],
    target_compatible_with = WIN_ONLY,
)

py_binary(
    name = "test_sign",
    srcs = ["test_sign.py"],
    data = [
        ":ducks_vac_cat",
        ":ducks_vac_driver",
        ":ducks_vac_inf_staged",
        "@windows_sdk_cpp//:signtool",
    ],
    legacy_create_init = 0,
    target_compatible_with = WIN_ONLY,
)

cc_binary(
    name = "ducks_vac_e2e_probe",
    srcs = ["e2e_probe.cc"],
    linkopts = select({
        "@platforms//os:windows": [
            "ole32.lib",
            "mmdevapi.lib",
            "propsys.lib",
            "uuid.lib",
        ],
        "//conditions:default": [],
    }),
    target_compatible_with = WIN_ONLY,
    deps = [
        "//audio/engine/mixer:virtual_driver_bridge",
    ],
)

py_binary(
    name = "setup_test_vm",
    srcs = ["setup_test_vm.py"],
    data = ["@windows_11_dev_vm//file"],
    legacy_create_init = 0,
    tags = ["manual"],
    target_compatible_with = WIN_ONLY,
)

windows_vm_test(
    name = "ducks_vac_vm_e2e_test",
    data = [
        ":ducks_vac_cat",
        ":ducks_vac_driver",
        ":ducks_vac_e2e_probe",
        ":ducks_vac_inf_staged",
        "//tools/ducks_vac_installer:ducks-vac-installer",
        "@windows_sdk_cpp//:signtool",
    ],
    guest_script = "vm_e2e_test.ps1",
    test_sign_driver = True,
)

py_test(
    name = "vm_test_runner_dryrun_test",
    srcs = ["//bazel:vm_test_runner.py"],
    args = [
        "--guest-script",
        "vm_e2e_test.ps1",
        "--test-sign-driver",
    ],
    data = [
        "vm_e2e_test.ps1",
        ":ducks_vac_cat",
        ":ducks_vac_driver",
        ":ducks_vac_e2e_probe",
        ":ducks_vac_inf_staged",
        "//tools/ducks_vac_installer:ducks-vac-installer",
        "@windows_sdk_cpp//:signtool",
    ],
    env = {
        "DUCKS_VM_BACKEND": "dryrun",
    },
    legacy_create_init = 0,
    main = "//bazel:vm_test_runner.py",
    target_compatible_with = WIN_ONLY,
)
