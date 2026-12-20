// SPDX-License-Identifier: Apache-2.0

package ui

import (
	"strings"
	"unicode"

	"github.com/charmbracelet/x/ansi"

	"github.com/joshkor1982/platformfieldmanual/cli/internal/markdown"
	"github.com/joshkor1982/platformfieldmanual/cli/internal/theme"
)

// A bounded plain-text transcript for TERM=dumb. Parse sequences across read
// boundaries. Never forward a child's escape codes to the host terminal.
type transcript struct {
	parser         *ansi.Parser
	lines          []string
	current        []rune
	cursor, offset int
}

const scrollback = 500

func (b *transcript) write(data []byte) {
	if b.parser == nil {
		b.parser = ansi.NewParser()
		b.parser.SetDataSize(256)
		b.parser.SetHandler(ansi.Handler{Print: b.print, Execute: b.control})
	}
	b.parser.Parse(data)
}

func (b *transcript) print(r rune) {
	if !unicode.IsPrint(r) {
		return
	}
	if b.cursor == len(b.current) {
		b.current = append(b.current, r)
	} else {
		b.current[b.cursor] = r
	}
	b.cursor++
	if len(b.current) >= 4096 {
		b.newline()
	}
}

func (b *transcript) control(ch byte) {
	switch ch {
	case '\r':
		b.cursor = 0
	case '\n':
		b.newline()
	case '\b':
		b.cursor = max(0, b.cursor-1)
	case '\t':
		for n := 8 - b.cursor%8; n > 0; n-- {
			b.print(' ')
		}
	}
}

func (b *transcript) newline() {
	if len(b.lines) == scrollback {
		b.lines = b.lines[1:]
	}
	b.lines = append(b.lines, strings.TrimRight(string(b.current), " "))
	if b.offset > 0 {
		b.scroll(1)
	}
	b.current, b.cursor = b.current[:0], 0
}

func (b *transcript) scroll(delta int) {
	b.offset = min(len(b.lines), max(0, b.offset+delta))
}

// Wrap only as far back as the visible rows. The live cursor belongs to
// the shell, so password prompts and line editing follow its echo settings.
func (b *transcript) view(w, h int, focus bool, t theme.Theme) []markdown.Line {
	out := make([]markdown.Line, h)
	for i := range out {
		out[i].Fill = t.Code
	}
	bottom := h
	for i := len(b.lines) - b.offset; i >= 0 && bottom > 0; i-- {
		var text string
		cur := -1
		if i == len(b.lines) {
			text = string(b.current)
			if focus {
				cur = b.cursor
			}
		} else {
			text = b.lines[i]
		}
		parts := wrappedCode(t, t.Code, text, cur, w, "")
		n := min(bottom, len(parts))
		copy(out[bottom-n:], parts[len(parts)-n:])
		bottom -= n
	}
	if bottom > 0 {
		copy(out, out[bottom:])
		for i := h - bottom; i < h; i++ {
			out[i] = markdown.Line{Fill: t.Code}
		}
	}
	return out
}
