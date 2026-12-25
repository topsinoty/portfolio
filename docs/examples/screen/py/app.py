from wit.exports.topsi.app_v1 import app


class Instance(app.Instance):
    def __init__(self):
        self.columns = 40
        self.rows = 10
        self.key = ""

    @classmethod
    def create(cls):
        return cls()

    @classmethod
    def restore(cls, state):
        return cls()

    def draw(self):
        width = max(self.columns, 24)
        edge = "+" + "-" * (width - 2) + "+\r\n"
        lines = [f"| screen {self.columns}x{self.rows}", f"| key: {self.key}", "| q quits"]
        body = "".join(line.ljust(width - 1) + "|\r\n" for line in lines)
        return app.Effect_Write("\x1b[2J\x1b[H" + edge + body + edge)

    def step(self, message):
        if isinstance(message, app.Message_Stdin) and message.value == "q":
            return [app.Effect_Exit(0)]
        if isinstance(message, app.Message_Stdin):
            self.key = message.value.replace("\x1b", "^[")
        if isinstance(message, app.Message_Resize):
            self.columns, self.rows = message.value.columns, message.value.rows
        if isinstance(message, app.Message_Stop):
            return [app.Effect_Exit(130)]
        if isinstance(message, app.Message_Result):
            return []
        return [self.draw()]

    def save(self):
        return b""


@app.guest
class App:
    instance = Instance
