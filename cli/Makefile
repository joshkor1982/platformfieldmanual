# The library is packed from the site's Markdown on every build, so the binary
# always matches the manuals in this checkout.
PREFIX ?= $(HOME)/.local
PYTHON ?= python3
DATA := internal/library/data/library.json.gz
LINT_VERSION := 2.16.0
LINTER = $(if $(wildcard bin/golangci-lint),bin/golangci-lint,golangci-lint)
FUZZTIME ?= 10s

.PHONY: build install data test coverage install-lint lint fuzz check-local check release clean

build: data
	CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o bin/pfm .

data:
	$(PYTHON) ../scripts/build_cli_data.py
	$(PYTHON) ../scripts/build_cli_licenses.py

test: data
	go vet ./...
	mkdir -p bin
	go test -coverprofile=bin/coverage.out ./...

# Weight packages by their number of statements. Fail if no total was read.
coverage: test
	@go tool cover -func=bin/coverage.out | awk '/^total:/ {print; pass = $$NF + 0 >= 85} \
		END {if (!pass) {print "Coverage must reach 85% of all statements."; exit 1}}'

install-lint:
	GOBIN="$(CURDIR)/bin" go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v$(LINT_VERSION)

lint: data
	@version=$$($(LINTER) version --short); \
		if test "$${version#v}" != "$(LINT_VERSION)"; then \
			echo "Run make install-lint for golangci-lint v$(LINT_VERSION)." >&2; exit 1; \
		fi
	$(LINTER) run ./...

# Seeds always run in go test. Bound the time per target and keep concurrent
# workers low because each search worker loads a full copy of the library.
# Check the name first because go test -fuzz succeeds even if nothing matches.
fuzz: data
	@set -e; for target in .:FuzzParse ./internal/markdown:FuzzRender ./internal/markdown:FuzzInline \
			./internal/library:FuzzSearch ./internal/library:FuzzWords; do \
		pkg=$${target%:*}; name=$${target#*:}; \
		echo "Fuzzing $$target"; \
		go test "$$pkg" -list '^Fuzz' | grep -Fxq "$$name" || { echo "Missing $$target" >&2; exit 1; }; \
		go test "$$pkg" -run '^$$' -fuzz "^$${name}$$" -fuzztime="$(FUZZTIME)" -parallel=2; \
	done

# With dependencies cached these checks also work offline. The race detector
# needs a C compiler. Check gofmt itself as well as its list of changed files.
check-local: coverage
	@set -e; files=$$(gofmt -l .); \
		if test -n "$$files"; then echo "Run gofmt -w on:"; echo "$$files"; exit 1; fi
	go mod tidy -diff
	go mod verify
	go test -race -short ./...

# CI and releases also run the pinned linter and live vulnerability scan.
check: check-local lint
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
