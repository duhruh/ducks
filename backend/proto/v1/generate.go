// This generates the protocol buffer code in go for the v1 proto spec.

//go:generate rm -rf auth graph
//go:generate mkdir auth graph
//go:generate -command protoc  ../../protoc/bin/protoc  -I ./ -I ../../protodeps/ducks  -I ../../protodeps/grpc-gateway -I ../../protodeps/googleapis --go_opt=paths=source_relative  --go-grpc_opt=paths=source_relative --grpc-gateway_opt=paths=source_relative
//go:generate -command swagger ../../protoc/bin/protoc  -I ./ -I ../../protodeps/ducks -I ../../protodeps/grpc-gateway -I ../../protodeps/googleapis
//go:generate protoc auth.proto --go_out=./auth --go-grpc_out=./auth --grpc-gateway_out=./auth
//go:generate swagger auth.proto --openapiv2_out=logtostderr=true:../../api/openapi-spec/
//go:generate protoc graph.proto --go_out=./graph --go-grpc_out=./graph --grpc-gateway_out=./graph
//go:generate swagger graph.proto --openapiv2_out=logtostderr=true:../../api/openapi-spec/
package v1
