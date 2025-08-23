
# workspace(name = "ducks")

# load("//:bazel/repositories.bzl", "archives")

# archives()

# # load("@googleapis//:repository_rules.bzl", "switched_rules_by_language")

# # switched_rules_by_language(
# #     name = "com_google_googleapis_imports",
# # )

# # load("//:bazel/go_deps.bzl", "go_deps")

# # go_deps()

# # load("@rules_proto_grpc//:repositories.bzl", "rules_proto_grpc_toolchains", "rules_proto_grpc_repos", "bazel_gazelle", "io_bazel_rules_go") # buildifier: disable=same-origin-load

# # rules_proto_grpc_toolchains()

# # rules_proto_grpc_repos()

# # io_bazel_rules_go()

# # bazel_gazelle()

# # load("@rules_proto_grpc//grpc-gateway:repositories.bzl", rules_proto_grpc_gateway_repos = "gateway_repos")

# # rules_proto_grpc_gateway_repos()

# # load("@rules_proto_grpc//go:repositories.bzl", rules_proto_grpc_go_repos = "go_repos")

# # rules_proto_grpc_go_repos()

# load("@rules_proto//proto:repositories.bzl", "rules_proto_dependencies", "rules_proto_toolchains")

# rules_proto_dependencies()

# rules_proto_toolchains()

# load("@com_github_grpc_grpc//bazel:grpc_deps.bzl", "grpc_deps")

# grpc_deps()

# load("@com_github_grpc_grpc//bazel:grpc_extra_deps.bzl", "grpc_extra_deps")
# grpc_extra_deps()


# load("@com_google_protobuf//:protobuf_deps.bzl", "protobuf_deps")

# protobuf_deps()

# # load("@io_bazel_rules_go//go:deps.bzl", "go_register_toolchains", "go_rules_dependencies")

# # go_rules_dependencies()

# # go_register_toolchains(version = "1.19.3")

# # load("@bazel_gazelle//:deps.bzl", "gazelle_dependencies")

# # gazelle_dependencies(go_sdk = "go_sdk")

# load("@com_github_grpc_ecosystem_grpc_gateway//:repositories.bzl", grpc_gateway_deps = "go_repositories")

# grpc_gateway_deps()

# load("@googleapis//:repository_rules.bzl", "switched_rules_by_language")

# # Initialize Google APIs with only C++ and Python targets
# switched_rules_by_language(
#     name = "com_google_googleapis_imports",
#     cc = True,
#     grpc = True,
#     python = True,
# )

# load("@hedron_compile_commands//:workspace_setup.bzl", "hedron_compile_commands_setup")

# hedron_compile_commands_setup()

# # JAVASCRIPT
# load("@aspect_bazel_lib//lib:repositories.bzl", "aspect_bazel_lib_dependencies", "register_copy_directory_toolchains", "register_copy_to_directory_toolchains")

# aspect_bazel_lib_dependencies()

# register_copy_directory_toolchains()

# register_copy_to_directory_toolchains()

# load("@bazel_skylib//:workspace.bzl", "bazel_skylib_workspace")

# bazel_skylib_workspace()

# load("@aspect_rules_js//js:repositories.bzl", "rules_js_dependencies")

# rules_js_dependencies()

# load("@rules_nodejs//nodejs:repositories.bzl", "DEFAULT_NODE_VERSION", "nodejs_register_toolchains")

# nodejs_register_toolchains(
#     name = "nodejs",
#     node_version = DEFAULT_NODE_VERSION,
# )

# load("@aspect_rules_ts//ts:repositories.bzl", "rules_ts_dependencies", "LATEST_TYPESCRIPT_VERSION")

# rules_ts_dependencies(
#     # This keeps the TypeScript version in-sync with the editor, which is typically best.
#     # ts_version_from = "//:package.json",

#     # Alternatively, you could pick a specific version, or use
#     # load("@aspect_rules_ts//ts:repositories.bzl", "LATEST_TYPESCRIPT_VERSION")
#     ts_version = LATEST_TYPESCRIPT_VERSION
# )

# load("@aspect_rules_swc//swc:dependencies.bzl", "rules_swc_dependencies")

# rules_swc_dependencies()

# load("@aspect_rules_swc//swc:repositories.bzl", "LATEST_SWC_VERSION", "swc_register_toolchains")

# swc_register_toolchains(
#     name = "swc",
#     swc_version = LATEST_SWC_VERSION,
# )

# load("@aspect_rules_jest//jest:dependencies.bzl", "rules_jest_dependencies")

# rules_jest_dependencies()

# load("@aspect_rules_js//npm:repositories.bzl", "npm_translate_lock")
# #https://docs-legacy.aspect.build/aspect-build/rules_js/v1.0.0-rc.1/docs/npm_import-docgen.html
# VSINSTALL="VCINSTALLDIR=C:\\\\Program Files (x86)\\\\Microsoft Visual Studio\\\\2019\\\\Community\\\\VC\\\\"

# npm_translate_lock(
#     name = "npm",
#     npmrc = "//:.npmrc",
#     pnpm_lock = "//:pnpm-lock.yaml",
#     verify_node_modules_ignored = "//:.bazelignore",
#     public_hoist_packages = {
#         "eslint-config-react-app": ["ui"],
#         "eslint@8.54.0": ["ui"],
#     },
#     lifecycle_hooks_envs = {
#          "tree-sitter": [VSINSTALL],
#          "tree-sitter-yaml": [VSINSTALL],
#          "tree-sitter-json": [VSINSTALL],
#     },
# )

# load("@npm//:repositories.bzl", "npm_repositories")

# npm_repositories()

# load("@bazel_features//:deps.bzl", "bazel_features_deps")

# bazel_features_deps()
