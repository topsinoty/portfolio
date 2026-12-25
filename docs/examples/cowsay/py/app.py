from wit.exports.topsi.app_v1 import app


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


class Instance(app.Instance):
    @classmethod
    def create(cls):
        return cls()

    @classmethod
    def restore(cls, state):
        return cls()

    def step(self, message):
        if isinstance(message, app.Message_Init):
            return [app.Effect_Write(cow(" ".join(message.value.args) or "moo")), app.Effect_Exit(0)]
        if isinstance(message, app.Message_Stop):
            return [app.Effect_Exit(130)]
        return []

    def save(self):
        return b""


@app.guest
class App:
    instance = Instance
