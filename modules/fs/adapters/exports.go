package adapters

import (
	"go.bytecodealliance.org/cm"

	"topsinoty.com/modules/contracts"
	"topsinoty.com/modules/contracts/wire"
	"topsinoty.com/modules/fs/core"
	provided "topsinoty.com/os/share/contracts/provide/files"
	"topsinoty.com/os/share/contracts/types"
)

type (
	statResult = cm.Result[provided.StatOutputShape, provided.StatOutput, types.Error]
	listResult = cm.Result[provided.Entries, provided.Entries, types.Error]
)

func Export(files *core.Files) {
	provided.Exports.Read = contracts.Serve1(func(path provided.Path) wire.Blob {
		contents, err := files.Read(string(path))

		return wire.Answer[wire.Blob](cm.ToList(contents), err)
	})

	provided.Exports.Write = contracts.Serve2(func(data cm.List[uint8], path provided.Path) wire.Unit {
		return wire.Done(files.Write(string(path), data.Slice()))
	})

	provided.Exports.Stat = contracts.Serve1(func(path provided.Path) statResult {
		found, err := files.Stat(string(path))
		size := provided.ByteCount(found.Size)

		return wire.Answer[statResult](provided.StatOutput{Directory: found.Directory, Size: size}, err)
	})

	provided.Exports.List = contracts.Serve1(func(path provided.Path) listResult {
		children, err := files.List(string(path))

		return wire.Answer[listResult](provided.Entries(cm.ToList(wire.Each(children, fileEntry))), err)
	})

	provided.Exports.Chdir = contracts.Serve1(func(path provided.Path) wire.Named[provided.Path] {
		return wire.Identified[provided.Path](files.Chdir(string(path)))
	})

	provided.Exports.Checkpoint = contracts.Serve0(func() wire.Named[provided.Revision] {
		return wire.Identified[provided.Revision](files.Checkpoint())
	})

	provided.Exports.Restore = contracts.Serve1(func(revision provided.Revision) wire.Unit {
		return wire.Done(files.Restore(string(revision)))
	})
}

func fileEntry(child core.Entry) provided.FileEntry {
	return provided.FileEntry{Name: types.ID(child.Name), Directory: child.Directory}
}
