package apiform

import (
	"bytes"
	"io"
	"mime/multipart"
	"reflect"
	"strings"
	"testing"
)

func TestOpenInlineGap(t *testing.T) {
	for _, value := range []reflect.Value{reflect.ValueOf(strings.NewReader("hello")), reflect.ValueOf(func() *io.Reader { var r io.Reader = strings.NewReader("hello"); return &r }()).Elem()} {
		var body bytes.Buffer
		w := multipart.NewWriter(&body)
		if err := new(encoder).encodeReader("doc", value, w); err != nil {
			t.Fatal(err)
		}
		if err := w.Close(); err != nil {
			t.Fatal(err)
		}
		p, err := multipart.NewReader(&body, w.Boundary()).NextPart()
		if err != nil {
			t.Fatal(err)
		}
		b, err := io.ReadAll(p)
		if err != nil || string(b) != "hello" || p.FormName() != "doc" || p.FileName() != "anonymous_file" {
			t.Fatal("wrong form part")
		}
	}
}
