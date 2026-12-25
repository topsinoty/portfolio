from wit.exports.topsi.app_v1 import app

FOLDER = "/home/visitor/.local/state/notes"
FILE = FOLDER + "/notes.txt"
MADE, READ, WRITTEN = 1, 2, 3


def fs(id, op, path, text=None):
    return app.Effect_Fs(app.FileRequest(id, op, path, None if text is None else text.encode()))


class Instance(app.Instance):
    def __init__(self, mode, draft="", notes=None):
        self.mode = mode
        self.draft = draft
        self.notes = notes or []

    @classmethod
    def create(cls):
        return cls("live")

    @classmethod
    def restore(cls, state):
        draft, *notes = state.decode().split("\n")
        return cls("live", draft, [note for note in notes if note])

    def render(self):
        listed = "".join(f"- {note}\r\n" for note in self.notes)
        return app.Effect_Write(f"\x1b[2J\x1b[HNotes\r\n{listed}> {self.draft}")

    def store(self):
        return fs(WRITTEN, app.FileOp.WRITE, FILE, "".join(note + "\n" for note in self.notes))

    def start(self, args):
        if args[:1] == ["add"]:
            self.mode, self.draft = "add", " ".join(args[1:])
        if args[:1] == ["list"]:
            self.mode = "list"
        return [fs(MADE, app.FileOp.MKDIR, FOLDER), fs(READ, app.FileOp.READ, FILE)]

    def answered(self, answer):
        if answer.id == READ:
            value = answer.outcome.value if isinstance(answer.outcome, app.Outcome_Value) else None
            found = value.value if isinstance(value, app.Value_Bytes) else b""
            self.notes = [line for line in found.decode().split("\n") if line]
            if self.mode == "list":
                return [app.Effect_Write("".join(f"- {note}\r\n" for note in self.notes)), app.Effect_Exit(0)]
            if self.mode == "add":
                self.notes.append(self.draft)
                return [self.store()]
            return [self.render()]
        if answer.id == WRITTEN and self.mode == "add":
            return [app.Effect_Write(f"added: {self.draft}\r\n"), app.Effect_Exit(0)]
        return []

    def typed(self, data):
        effects = []
        for character in data:
            if character == "\x1b":
                return [app.Effect_Exit(0)]
            if character == "\r" and self.draft:
                self.notes.append(self.draft)
                self.draft = ""
                effects.append(self.store())
            elif character == "\x7f":
                self.draft = self.draft[:-1]
            elif character >= " ":
                self.draft += character
        return [*effects, self.render()]

    def step(self, message):
        if isinstance(message, app.Message_Init):
            return self.start(message.value.args)
        if isinstance(message, app.Message_Result):
            return self.answered(message.value)
        if isinstance(message, app.Message_Stdin):
            return self.typed(message.value)
        if isinstance(message, app.Message_Stop):
            return [app.Effect_Exit(130)]
        return [self.render()] if self.mode == "live" else []

    def save(self):
        return "\n".join([self.draft, *self.notes]).encode()


@app.guest
class App:
    instance = Instance
