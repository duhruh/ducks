FROM golang:1.17.2 as base

ARG GIT_COMMIT
ARG BUILD_TIME
ARG VERSION
ARG CONFIG_PKG=github.com/duhruh/ducks/pkg
ARG GITHUB_TOKEN

COPY . /app

WORKDIR /app

# RUN apk add bash curl protoc
RUN apt-get update && apt-get install unzip

RUN curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg |  dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg \
&&  chmod go+r /usr/share/keyrings/githubcli-archive-keyring.gpg \
&& echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" |  tee /etc/apt/sources.list.d/github-cli.list > /dev/null \
&&  apt update \
&&  apt install gh -y

# RUN gh auth login --with-token < $GITHUB_TOKEN


ENV GH_TOKEN=$GITHUB_TOKEN
RUN go generate ./protoc
# RUN rm /app/protoc/bin/protoc
# RUN ln -s /usr/bin/protoc /app/protoc/bin/protoc
RUN cd tools && go generate 
RUN go generate ./protodeps
RUN go generate ./proto/v1

ENV GIT_COMMIT=$GIT_COMMIT
ENV BUILD_TIME=$BUILD_TIME
ENV VERSION=$VERSION
ENV CONFIG_PKG=$CONFIG_PKG


FROM base as builder 

RUN  GO111MODULE=on CGO_ENABLED=0 go build -ldflags \ 
       "-X '${CONFIG_PKG}.GitCommit=${GIT_COMMIT}' -X '${CONFIG_PKG}.BuildTime=${BUILD_TIME}' -X '${CONFIG_PKG}.Version=${VERSION}'" \ 
       -o ducks cmd/main.go 

FROM base as server-dev

ENTRYPOINT   GO111MODULE=on CGO_ENABLED=0 go run -ldflags \ 
       "-X '${CONFIG_PKG}.GitCommit=${GIT_COMMIT}' -X '${CONFIG_PKG}.BuildTime=${BUILD_TIME}' -X '${CONFIG_PKG}.Version=${VERSION}'" \ 
        cmd/main.go 

FROM alpine

RUN apk add --no-cache \
        ca-certificates

COPY --from=builder /app/ducks /app/ducks
COPY --from=builder /app/api    /app/api

RUN chmod +x /app/ducks

ENTRYPOINT ["/app/ducks"]