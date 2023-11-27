#!/usr/bin/env bash

set -ex

mkdir tmp
mkdir -p proto/v1/audio
cd tmp
curl -sSL -k https://gitea/duhruh/ducks/archive/main.zip -o ducks-main.zip -L
unzip ducks-main.zip -d .

cp -R ducks/proto/v1/audio ../proto/v1
rm -rf ducks-main.zip ducks 

cd ..
rm -rf tmp