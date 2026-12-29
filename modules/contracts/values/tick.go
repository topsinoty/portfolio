package values

import "math"

const lastTick uint64 = 1 << 53

func Deadline(tick, interval uint64) (uint64, error) {
	if interval == 0 || interval > lastTick || tick > lastTick-interval {
		return 0, Invalid
	}

	return tick + interval, nil
}

func Saturating(first, second uint64) uint64 {
	if first > math.MaxUint64-second {
		return math.MaxUint64
	}

	return first + second
}
