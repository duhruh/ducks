#!/bin/bash


# PreLoad.cmake takes care of the defaults
# cmake -B build -G "Visual Studio 16 2019" -T ClangCL
cmake -B build
cmake --build build --target clean
cmake --build build --target Ducks