# Compila los dos ejecutables. Necesita nasm, ld y el ld de mingw-w64.
# Sin eso instalado: scripts/build.sh lo corre dentro de Docker.

NASM     := nasm
# reloc-rel-dword avisa por cada acceso relativo a RIP entre secciones: es lo que queremos.
NASMFLAGS := -w+all -w-reloc-rel-dword -Werror -Isrc/
LD       := ld
WINLD    := x86_64-w64-mingw32-ld
WINLIB   := /usr/x86_64-w64-mingw32/lib

LINUX := build/tragabolas
WIN   := build/tragabolas.exe

.PHONY: all site clean
all: $(LINUX) $(WIN)

build/%.elf.o: src/%.asm src/screens.inc | build
	$(NASM) -f elf64 $(NASMFLAGS) -o $@ $<

build/%.win.o: src/%.asm src/screens.inc | build
	$(NASM) -f win64 $(NASMFLAGS) -o $@ $<

$(LINUX): build/linux.elf.o build/game.elf.o
	$(LD) -s -z noexecstack -o $@ $^

$(WIN): build/windows.win.o build/game.win.o
	$(WINLD) -s -e start --subsystem console --no-insert-timestamp -L$(WINLIB) -o $@ $^ -lkernel32

# Sitio estatico: la web mas los ejecutables, uno para emular y los dos para bajar.
site: all
	rm -rf build/site
	cp -r web build/site
	cp $(LINUX) $(WIN) build/site/

build:
	mkdir -p $@

clean:
	rm -rf build
