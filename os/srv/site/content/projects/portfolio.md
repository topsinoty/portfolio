+++
id = 'portfolio'
title = 'Paper trail'
summary = 'One set of project notes becomes a CV, a print résumé and two ways to browse.'
start = 2026
end = 2026
role = 'Developer'
kind = 'Publishing'
team = false
contribution = 'Defined content schemas and a renderer shared by the browser and the release build.'
outcome = 'Each view points back to the same project descriptions.'
note = 'Try printing this page.'
artwork = 'paper'
tools = ['typescript', 'liquid', 'markdown']
related = ['tap-tempo']
metrics = []

[[evidence]]
label = 'View sample source'
href = '#source'
+++

Each project owns its dates, role and tools. The build looks up those details by ID, checks the references and writes ordinary HTML pages.
