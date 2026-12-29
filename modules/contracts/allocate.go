//go:build tinygo.wasm

package contracts

import "unsafe"

var held [][]uint64

//go:wasmexport cabi_realloc
func realloc(old unsafe.Pointer, oldSize, _, size uint32) unsafe.Pointer {
	if size <= oldSize {
		return old
	}

	block := make([]uint64, (size+7)/8)
	held = append(held, block)
	fresh := unsafe.Pointer(unsafe.SliceData(block))
	copy(unsafe.Slice((*byte)(fresh), size), unsafe.Slice((*byte)(old), oldSize))

	return fresh
}

func Serve2[A, B, R any](handle func(A, B) R) func(A, B) R {
	return func(first A, second B) R {
		held = nil

		return handle(first, second)
	}
}

func Serve1[A, R any](handle func(A) R) func(A) R {
	return func(only A) R {
		held = nil

		return handle(only)
	}
}

func Serve0[R any](handle func() R) func() R {
	return func() R {
		held = nil

		return handle()
	}
}

func Serve3[A, B, C, R any](handle func(A, B, C) R) func(A, B, C) R {
	return func(first A, second B, third C) R {
		held = nil

		return handle(first, second, third)
	}
}

func Serve4[A, B, C, D, R any](handle func(A, B, C, D) R) func(A, B, C, D) R {
	return func(first A, second B, third C, fourth D) R {
		held = nil

		return handle(first, second, third, fourth)
	}
}

func Serve5[A, B, C, D, E, R any](handle func(A, B, C, D, E) R) func(A, B, C, D, E) R {
	return func(first A, second B, third C, fourth D, fifth E) R {
		held = nil

		return handle(first, second, third, fourth, fifth)
	}
}

func Serve6[A, B, C, D, E, F, R any](handle func(A, B, C, D, E, F) R) func(A, B, C, D, E, F) R {
	return func(first A, second B, third C, fourth D, fifth E, sixth F) R {
		held = nil

		return handle(first, second, third, fourth, fifth, sixth)
	}
}
