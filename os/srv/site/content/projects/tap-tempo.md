+++
id = 'tap-tempo'
title = 'Tap tempo'
summary = 'A small rhythm tool that finds a tempo from the spaces between taps.'
start = 2025
end = 2025
role = 'Developer'
kind = 'Audio'
team = false
contribution = 'Designed the tap target, keyboard control and reset behavior.'
outcome = 'A simple counter works without access to the microphone.'
note = 'The space bar works too.'
artwork = 'pulse'
tools = ['typescript', 'web-apis']
related = ['qr-studio']
metrics = []

[[evidence]]
label = 'View sample source'
href = '#source'
+++

After a long pause the next tap starts a fresh count. Until a second tap arrives, there is no tempo to display.
