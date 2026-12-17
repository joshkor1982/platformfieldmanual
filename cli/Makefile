# The library is packed from the site's Markdown on every build, so the binary
# always matches the manuals in this checkout.
PREFIX ?= $(HOME)/.local
PYTHON ?= python3
DATA := internal/library/data/library.json.gz

.PHONY: build install data test check release clean

build: data
	CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o bin/pfm .

data:
	$(PYTHON) ../scripts/build_cli_data.py
	$(PYTHON) ../scripts/build_cli_licenses.py

test: data
	go vet ./...
	go test ./...

# Everything the pipeline checks before it builds. It needs a C compiler, for
# the race detector, and the network, for the list of known vulnerabilities.
check: test
	@test -z "$$(gofmt -l .)" || { echo "Run gofmt -w on:"; gofmt -l .; exit 1; }
	go mod tidy -diff
	go mod verify
	go test -race -short ./...
	go tool govulncheck ./...

install: build
	mkdir -p $(PREFIX)/bin
	install -m 0755 bin/pfm $(PREFIX)/bin/pfm

# Ready-made downloads. The names carry no version, so a link to the latest
# release never goes stale; `pfm --version` prints the edition.
PLATFORMS := macos-arm64/darwin/arm64 macos-intel/darwin/amd64 \
	linux-amd64/linux/amd64 linux-arm64/linux/arm64 windows-amd64/windows/amd64

release: data
	rm -rf release && mkdir -p release
	set -e; for p in $(PLATFORMS); do \
		name=$${p%%/*}; rest=$${p#*/}; os=$${rest%/*}; arch=$${rest#*/}; \
		exe=pfm; [ $$os = windows ] && exe=pfm.exe; \
		mkdir -p release/$$name; \
		CGO_ENABLED=0 GOOS=$$os GOARCH=$$arch go build -trimpath -ldflags "-s -w" -o release/$$name/$$exe .; \
		if [ $$os = windows ]; then (cd release/$$name && zip -q ../pfm-$$name.zip $$exe); \
		else COPYFILE_DISABLE=1 tar -czf release/pfm-$$name.tar.gz -C release/$$name $$exe; fi; \
		rm -r release/$$name; \
	done
	cd release && (sha256sum pfm-* 2>/dev/null || shasum -a 256 pfm-*) > checksums.tmp && mv checksums.tmp pfm-checksums.txt

clean:
	rm -rf bin release $(DATA) internal/library/data/licenses.txt
