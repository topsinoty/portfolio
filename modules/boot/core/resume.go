package core

const packagesService = "os.packages#Packages"

func (live *epoch) resumePackages() {
	if live.packages.Service == "" {
		return
	}

	for last := ""; ; {
		output, err := live.call(live.packages, "Resume", live.encoding.After(last))

		if err != nil {
			live.reports.add("installed modules after " + last + " were not made ready: " + err.Error())

			return
		}

		name, problem := live.encoding.Resumed(output)

		if name == "" {
			return
		}

		if problem != "" {
			live.reports.add(name + " was not made ready: " + problem)
		}

		last = name
	}
}
