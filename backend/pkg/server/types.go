package server

import (
	"sync"
)

type WaitGroupServerGenerator func(wg *sync.WaitGroup)
