package main

import (
	"fmt"
	"os"
)

/*
*
{"NotHandled":true,"Sizes":{"WordSize":8,"MaxAlign":8},"Packages":[]}
error: unable to load JSON files: unable to walk json: unable to open package JSON file: open \C:\users\duhruh\_bazel_duhruh\oqjxey4n\execroot\ducks\bazel-out\x64_windows-fastbuild\bin\external\org_golang_x_sys\inorg_golang_x_sys\internal\unsafeheader\unsafeheader.pkg.json: The filename, directory name, or volume label syntax is incorrect.
duhruh@Rocket MINGW64 ~/Documents/GitHub/megaduck/ducks (main)
*/
func main() {
	jsonfile := `\C:\users\duhruh\_bazel_duhruh\oqjxey4n\execroot\ducks\bazel-out\x64_windows-fastbuild\bin\external\org_golang_x_sys\internal\unsafeheader\unsafeheader.pkg.json`

	f, err := os.Open(jsonfile)
	defer f.Close()
	if err != nil {
		panic(err)
	}

	fmt.Printf("we did it")
}
