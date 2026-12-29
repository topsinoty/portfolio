package loader

type Encoding interface {
	Serve(requester Requester, request Request) (outcome []byte, answered bool)
	Input(text string, entered bool) []byte
	Replaced(successor string, failure error) (outcome []byte)
	Finish(process string, outcome []byte) []byte
}
