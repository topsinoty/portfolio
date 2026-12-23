mod editor;

wit_bindgen::generate!({
    path: ["../../os/share/interfaces/core@1.wit", "../../os/share/interfaces/editor@1.wit"],
    world: "topsi:editor/editing",
    generate_all,
});

pub use editor::Editor;
pub use exports::topsi::editor::editor::{
    Effect, Failed, Message, Open, Refused, Replied, Request, State, Status,
};
pub use topsi::core::types::{Backend, Call, Kind, Reply, WriteFile};

topsi_core::component!(Editor, exports::topsi::editor::editor, without config);
