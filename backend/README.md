# Ducks Backend

[![Build Status](https://drone/api/badges/duhruh/ducks-backend/status.svg)](https://drone/duhruh/ducks-backend)
[![Coverage](https://sonarqube/api/project_badges/measure?project=ducks.backend&metric=coverage&token=36c8b27f7041a686b81fbc2b3ef3f4447a51787d)](https://sonarqube/dashboard?id=ducks.backend)

https://github.com/techschool/pcbook-go/blob/master/cmd/server/main.go
https://github.com/golang-jwt/jwt

https://www.youtube.com/watch?v=Zf9G2KzYs7w&ab_channel=TECHSCHOOL
https://www.youtube.com/watch?v=kVpB-uH6X-s&ab_channel=TECHSCHOOL
https://stackoverflow.com/questions/52634217/access-multiple-grpc-services-over-the-same-connection

docker build . -t duhruh/ducks --add-host=gitea:192.168.2.4


docker build . -t duhruh/ducks --add-host=gitea:192.168.2.4 --build-arg GIT_COMMIT=$(git rev-parse HEAD)  --build-arg BUILD_TIME="$(date -u)"

kubectl.exe patch pvc ducks-database-claim -p '{"metadata":{"finalizers":null}}' -n ducks

kubectl.exe patch pod ducks-database-745c65f5c9-2nwvf -p '{"metadata":{"finalizers":null}}' -n ducks


https://github.com/DATA-DOG/go-sqlmock/issues/179


grpc-gateway https://swagger.io/docs/specification/2-0/api-host-and-base-path/