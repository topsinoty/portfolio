package loader

import (
	"bytes"
	"encoding/binary"
	"math"
	"strings"
	"unicode/utf8"
)

const typesPackage = "os:types/"

var primitiveValues = []byte{
	0x7f, 0x7e, 0x7d, 0x7c, 0x7b, 0x7a, 0x79,
	0x78, 0x77, 0x76, 0x75, 0x74, 0x73, 0x64,
}

type reader struct {
	contents []byte
	at       int
	broken   bool
}

func (source *reader) done() bool {
	return source.broken || source.at >= len(source.contents)
}

func (source *reader) take(count int) []byte {
	if source.broken || count < 0 || count > len(source.contents)-source.at {
		source.broken = true

		return []byte{}
	}

	taken := source.contents[source.at : source.at+count]
	source.at += count

	return taken
}

func (source *reader) rest() []byte {
	return source.take(len(source.contents) - source.at)
}

func (source *reader) byte() byte {
	taken := source.take(1)

	if len(taken) == 0 {
		return 0
	}

	return taken[0]
}

func (source *reader) size() int {
	value, width := binary.Uvarint(source.contents[min(source.at, len(source.contents)):])

	if source.broken || width <= 0 || width > 5 || value > math.MaxUint32 || value > math.MaxInt {
		source.broken = true

		return 0
	}

	source.at += width

	return int(value)
}

func (source *reader) name() string {
	text := source.take(source.size())

	if !utf8.Valid(text) {
		source.broken = true
	}

	return string(text)
}

func (source *reader) externName() string {
	if prefix := source.byte(); prefix > 1 {
		source.broken = true
	}

	return source.name()
}

func (source *reader) kind() byte {
	kind := source.byte()

	if kind == 0 && source.byte() != 0x11 || kind > 5 {
		source.broken = true
	}

	return kind
}

func (source *reader) primitive() bool {
	return source.at < len(source.contents) &&
		bytes.IndexByte(primitiveValues, source.contents[source.at]) >= 0
}

func (source *reader) typeReference() {
	switch source.kind() {
	case 2:
		if source.primitive() {
			source.byte()
		} else {
			source.size()
		}
	case 3:
		if bound := source.byte(); bound == 0 {
			source.size()
		} else if bound != 1 {
			source.broken = true
		}
	default:
		source.size()
	}
}

func (source *reader) names(into map[string]bool, imported bool) {
	for remaining := source.size(); remaining > 0 && !source.broken; remaining-- {
		name := source.externName()

		if imported {
			source.typeReference()
		} else {
			source.kind()
			source.size()

			if described := source.byte(); described == 1 {
				source.typeReference()
			} else if described != 0 {
				source.broken = true
			}
		}

		if !imported || !strings.HasPrefix(name, typesPackage) {
			into[name] = true
		}
	}

	if !source.done() {
		source.broken = true
	}
}
