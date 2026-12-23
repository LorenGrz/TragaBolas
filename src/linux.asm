; Capa de Linux x86-64: syscalls directas, sin libc.
; Este mismo ejecutable es el que corre la version web (ver web/linux.mjs).

bits 64
default rel

global _start, plat_seed, plat_key, plat_sleep, plat_write
extern game_main

SYS_READ        equ 0
SYS_WRITE       equ 1
SYS_IOCTL       equ 16
SYS_NANOSLEEP   equ 35
SYS_EXIT        equ 60
SYS_GETRANDOM   equ 318

TCGETS          equ 0x5401
TCSETS          equ 0x5402
TIOCGWINSZ      equ 0x5413
EINTR           equ 4

; struct termios del kernel (no la de glibc)
TIO_IFLAG       equ 0
TIO_LFLAG       equ 12
TIO_VTIME       equ 17 + 5
TIO_VMIN        equ 17 + 6
TIO_SIZE        equ 36
ICRNL_IXON      equ 0x500
RAW_LFLAGS      equ 0x800B      ; ISIG | ICANON | ECHO | IEXTEN

MIN_COLS        equ 80
MIN_ROWS        equ 24

section .data

enter_seq:      db 27, "[?1049h", 27, "[?25l", 27, "[2J"
ENTER_LEN       equ $ - enter_seq
leave_seq:      db 27, "[0m", 27, "[?25h", 27, "[?1049l"
LEAVE_LEN       equ $ - leave_seq
msg_tty:        db "tragabolas: hay que correrlo en una terminal", 10
MSG_TTY_LEN     equ $ - msg_tty
msg_size:       db "tragabolas: la terminal tiene que ser de 80x24 o mas grande", 10
MSG_SIZE_LEN    equ $ - msg_size

section .bss

saved_tio:      resb TIO_SIZE
raw_tio:        resb TIO_SIZE
winsize:        resw 4
sleep_time:     resq 2
seed:           resd 1
key:            resb 1
esc_state:      resb 1          ; 0 normal, 1 llego ESC, 2 dentro de una secuencia

section .text

_start:
    mov eax, SYS_IOCTL
    xor edi, edi
    mov esi, TCGETS
    lea rdx, [saved_tio]
    syscall
    test eax, eax
    jnz .no_tty
    mov eax, SYS_IOCTL
    mov edi, 1
    mov esi, TIOCGWINSZ
    lea rdx, [winsize]
    syscall
    test eax, eax
    jnz .no_tty

    movzx eax, word [winsize]
    movzx ecx, word [winsize + 2]
    test eax, eax               ; algunas pty no informan el tamano
    jz .size_ok
    cmp eax, MIN_ROWS
    jb .too_small
    cmp ecx, MIN_COLS
    jb .too_small
.size_ok:

    lea rsi, [saved_tio]
    lea rdi, [raw_tio]
    mov ecx, TIO_SIZE
    rep movsb
    and dword [raw_tio + TIO_IFLAG], ~ICRNL_IXON
    and dword [raw_tio + TIO_LFLAG], ~RAW_LFLAGS
    mov byte [raw_tio + TIO_VMIN], 0
    mov byte [raw_tio + TIO_VTIME], 0
    lea rdx, [raw_tio]
    call set_termios

    lea rsi, [enter_seq]
    mov edx, ENTER_LEN
    call plat_write
    call game_main
    lea rsi, [leave_seq]
    mov edx, LEAVE_LEN
    call plat_write
    lea rdx, [saved_tio]
    call set_termios
    xor edi, edi
    jmp exit

.no_tty:
    lea rsi, [msg_tty]
    mov edx, MSG_TTY_LEN
    jmp .fail
.too_small:
    lea rsi, [msg_size]
    mov edx, MSG_SIZE_LEN
.fail:
    mov edi, 2
    mov eax, SYS_WRITE
    syscall
    mov edi, 1

exit:
    mov eax, SYS_EXIT
    syscall

; rdx = termios
set_termios:
    mov eax, SYS_IOCTL
    xor edi, edi
    mov esi, TCSETS
    syscall
    ret

plat_seed:
    mov eax, SYS_GETRANDOM
    lea rdi, [seed]
    mov esi, 4
    xor edx, edx
    syscall
    mov eax, [seed]
    ret

; Descarta las secuencias de escape: sin esto, la flecha izquierda (ESC [ D)
; se leeria como una D y moveria al cocodrilo para la derecha.
plat_key:
    xor eax, eax                ; SYS_READ
    xor edi, edi
    lea rsi, [key]
    mov edx, 1
    syscall
    cmp eax, 1
    jne .none
    movzx eax, byte [key]
    movzx ecx, byte [esc_state]
    cmp ecx, 1
    je .after_esc
    ja .in_sequence
    cmp eax, 27
    je .start_esc
    ret
.start_esc:
    mov byte [esc_state], 1
    jmp plat_key
.after_esc:
    cmp eax, '['
    je .start_sequence
    cmp eax, 'O'
    je .start_sequence
    cmp eax, 27
    je plat_key
    mov byte [esc_state], 0
    ret
.start_sequence:
    mov byte [esc_state], 2
    jmp plat_key
.in_sequence:
    cmp eax, 0x40               ; termina con un byte entre @ y ~
    jb plat_key
    mov byte [esc_state], 0
    jmp plat_key
.none:
    xor eax, eax
    ret

; edi = milisegundos (menos de 1000)
plat_sleep:
    imul edi, edi, 1000000
    mov qword [sleep_time], 0
    mov [sleep_time + 8], rdi
    mov eax, SYS_NANOSLEEP
    lea rdi, [sleep_time]
    xor esi, esi
    syscall
    ret

; rsi = buffer, edx = largo
plat_write:
    mov eax, SYS_WRITE
    mov edi, 1
    syscall
    cmp rax, -EINTR
    je plat_write
    test rax, rax
    jle .done                   ; la terminal se cerro
    add rsi, rax
    sub edx, eax
    jnz plat_write
.done:
    ret
