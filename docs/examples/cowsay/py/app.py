import gc
import json

from wit.exports.topsi.app_v1 import app

gc.disable()


def cow(text):
    width = len(text) + 2
    lines = [
        " " + "_" * width,
        f"< {text} >",
        " " + "-" * width,
        r"        \   ^__^",
        r"         \  (oo)\_______",
        "            (__)\\       )\\/\\",
        "                ||----w |",
        "                ||     ||",
    ]
    return "".join(line + "\r\n" for line in lines)


def latest(outcome):
    found = None
    if isinstance(outcome, app.Outcome_Value) and isinstance(outcome.value, app.Value_Json):
        found = json.loads(outcome.value.value)
    return found if isinstance(found, str) else "moo"


def say(text):
    return [app.Effect_Write(cow(text)), app.Effect_Exit(0)]


class Instance(app.Instance):
    @classmethod
    def create(cls):
        return cls()

    @classmethod
    def restore(cls, state):
        return cls()

    def step(self, message):
        if isinstance(message, app.Message_Init) and message.value.args:
            return say(" ".join(message.value.args))
        if isinstance(message, app.Message_Init):
            return [app.Effect_Call(app.ServiceCall(1, "notes@1", "latest", "{}"))]
        if isinstance(message, app.Message_Result) and message.value.id == 1:
            return say(latest(message.value.outcome))
        if isinstance(message, app.Message_Stop):
            return [app.Effect_Exit(130)]
        return []

    def save(self):
        return b""


@app.guest
class App:
    instance = Instance
