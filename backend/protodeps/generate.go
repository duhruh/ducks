//go:generate rm -rf grpc-gateway.zip
//go:generate rm -rf grpc-gateway
//go:generate rm -rf grpc-gateway-2.6.0
//go:generate curl https://github.com/grpc-ecosystem/grpc-gateway/archive/v2.6.0.zip -o grpc-gateway.zip -L
//go:generate unzip grpc-gateway.zip -d .
//go:generate sleep .25
//go:generate mv grpc-gateway-2.6.0 grpc-gateway
//go:generate rm -rf googleapis.zip
//go:generate rm -rf googleapis
//go:generate rm -rf googleapis-fb6fa4cfb16917da8dc5d23c2494d422dd3e9cd4
//go:generate curl https://github.com/googleapis/googleapis/archive/fb6fa4cfb16917da8dc5d23c2494d422dd3e9cd4.zip -o googleapis.zip -L
//go:generate unzip googleapis.zip
//go:generate sleep .25
//go:generate mv googleapis-fb6fa4cfb16917da8dc5d23c2494d422dd3e9cd4 googleapis
//go:generate rm -rf ducks-main.zip
//go:generate rm -rf ducks
//go:generate rm -rf ../proto/v1/audio
//go:generate mkdir ../proto/v1/audio
//go:generate gh release download --repo=duhruh/ducks --archive=zip v0.0.0
//go:generate unzip ducks-0.0.0.zip -d .
//go:generate mv ducks-0.0.0 ducks
//go:generate -command protoc ../protoc/bin/protoc  -I ./  --go_opt=paths=source_relative  --go-grpc_opt=paths=source_relative
//go:generate protoc ducks/proto/v1/audio/audio.proto --go_out=. --go-grpc_out=.
//go:generate mv ducks/proto/v1/audio/audio.pb.go ../proto/v1/audio/
//go:generate mv ducks/proto/v1/audio/audio_grpc.pb.go ../proto/v1/audio/
package protodeps
