import gc
import json

from wit.exports.topsi.app_v1 import app

gc.disable()

OPENED, DRAWN = 1, 2


def call(id, method, args):
    text = json.dumps(args, separators=(",", ":"), sort_keys=True)
    return app.Effect_Call(app.ServiceCall(id, "display@1", method, text))


class Instance(app.Instance):
    def __init__(self):
        self.surface = 0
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
        edge = "+" + "-" * (width - 2) + "+"
        body = [f"| screen {self.columns}x{self.rows}", f"| key: {self.key}", "| q quits"]
        texts = [edge, *(line.ljust(width - 1) + "|" for line in body), edge]
        lines = [{"after": [], "before": [{"style": "", "text": text}], "index": index} for index, text in enumerate(texts)]
        frame = {"dropped": 0, "lines": lines, "total": len(lines)}
        return [call(DRAWN, "draw", {"frame": frame, "surface": self.surface})]

    def input(self, event):
        if isinstance(event, app.Input_Key) and event.value.key.key == "q":
            return [app.Effect_Exit(0)]
        if isinstance(event, app.Input_Key):
            self.key = event.value.key.key
            return self.draw()
        if isinstance(event, app.Input_Resize):
            self.columns, self.rows = event.value.size.columns, event.value.size.rows
            return self.draw()
        if isinstance(event, app.Input_Close):
            return [app.Effect_Exit(0)]
        return []

    def step(self, message):
        if isinstance(message, app.Message_Init):
            return [call(OPENED, "open", {"title": "screen"})]
        if isinstance(message, app.Message_Result) and message.value.id == OPENED:
            outcome = message.value.outcome
            if isinstance(outcome, app.Outcome_Value) and isinstance(outcome.value, app.Value_Json):
                self.surface = int(json.loads(outcome.value.value))
                return self.draw()
        if isinstance(message, app.Message_Input):
            return self.input(message.value)
        if isinstance(message, app.Message_Stop):
            return [app.Effect_Exit(130)]
        return []

    def save(self):
        return b""


@app.guest
class App:
    instance = Instance
