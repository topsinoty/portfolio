package adapters

import (
	"encoding/base64"

	"topsinoty.com/modules/contracts/input"
	"topsinoty.com/modules/contracts/values"
	"topsinoty.com/modules/fs/core"
)

func encode(tree core.Tree) []byte {
	stored := map[string]*string{}

	for name, node := range tree {
		stored[name] = nil

		if !node.Directory {
			text := base64.StdEncoding.EncodeToString(node.Contents)
			stored[name] = &text
		}
	}

	return values.Encode(stored)
}

func decode(encoded []byte) (core.Tree, error) {
	stored, err := input.JSON[map[string]*string](encoded, "required")

	if err != nil {
		return nil, err
	}

	tree := core.Tree{}

	for name, text := range stored {
		if text == nil {
			tree[name] = core.Node{Directory: true}
			continue
		}

		contents, err := base64.StdEncoding.DecodeString(*text)

		if err != nil {
			return nil, values.Invalid
		}

		tree[name] = core.Node{Contents: contents}
	}

	return tree, nil
}
