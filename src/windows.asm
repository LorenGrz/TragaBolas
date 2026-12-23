; Capa de Windows x64: API de consola de kernel32, sin runtime de C.

bits 64
default rel

global start, plat_seed, plat_key, plat_sleep, plat_write
extern game_main
extern GetStdHandle, GetConsoleMode, SetConsoleMode
extern GetConsoleOutputCP, SetConsoleOutputCP, GetConsoleScreenBufferInfo
extern GetNumberOfConsoleInputEvents, ReadConsoleInputW
extern WriteFile, Sleep, QueryPerformanceCounter, ExitProcess

STD_INPUT       equ -10
STD_OUTPUT      equ -11
STD_ERROR       equ -12
CP_UTF8         equ 65001

OUT_VT_FLAGS    equ 0x0005      ; PROCESSED_OUTPUT | VIRTUAL_TERMINAL_PROCESSING
; EXTENDED_FLAGS solo: apaga eco, linea, Ctrl+C del sistema y la seleccion con el
; mouse, que congela la salida mientras esta activa.
IN_RAW_FLAGS    equ 0x0080

; INPUT_RECORD
REC_TYPE        equ 0
REC_KEY_DOWN    equ 4
REC_CHAR        equ 14
KEY_EVENT       equ 1

; CONSOLE_SCREEN_BUFFER_INFO.srWindow
WIN_LEFT        equ 10
WIN_TOP         equ 12
WIN_RIGHT       equ 14
WIN_BOTTOM      equ 16

MIN_COLS        equ 80
MIN_ROWS        equ 24

; Llamada Win64: pila alineada a 16, 32 bytes de shadow space y lugar para un
; quinto argumento en [rsp + 32].
%macro api_begin 0
    push rbp
    mov rbp, rsp
    and rsp, -16
    sub rsp, 48
%endmacro

%macro api_end 0
    leave
    ret
%endmacro

section .data

enter_seq:      db 27, "[?1049h", 27, "[?25l", 27, "[2J"
ENTER_LEN       equ $ - enter_seq
leave_seq:      db 27, "[0m", 27, "[?25h", 27, "[?1049l"
LEAVE_LEN       equ $ - leave_seq
msg_tty:        db "tragabolas: hay que correrlo en una terminal", 13, 10
MSG_TTY_LEN     equ $ - msg_tty
msg_size:       db "tragabolas: la terminal tiene que ser de 80x24 o mas grande", 13, 10
MSG_SIZE_LEN    equ $ - msg_size

section .bss

h_in:           resq 1
h_out:          resq 1
counter:        resq 1
in_mode:        resd 1
out_mode:       resd 1
out_cp:         resd 1
count:          resd 1
record:         resb 20
screen_info:    resb 24

section .text

start:
    and rsp, -16
    sub rsp, 48

    mov ecx, STD_INPUT
    call GetStdHandle
    mov [h_in], rax
    mov ecx, STD_OUTPUT
    call GetStdHandle
    mov [h_out], rax

    mov rcx, [h_in]
    lea rdx, [in_mode]
    call GetConsoleMode
    test eax, eax
    jz .no_tty
    mov rcx, [h_out]
    lea rdx, [out_mode]
    call GetConsoleMode
    test eax, eax
    jz .no_tty

    mov rcx, [h_out]
    lea rdx, [screen_info]
    call GetConsoleScreenBufferInfo
    test eax, eax
    jz .no_tty
    movsx eax, word [screen_info + WIN_RIGHT]
    movsx ecx, word [screen_info + WIN_LEFT]
    sub eax, ecx
    cmp eax, MIN_COLS - 1
    jl .too_small
    movsx eax, word [screen_info + WIN_BOTTOM]
    movsx ecx, word [screen_info + WIN_TOP]
    sub eax, ecx
    cmp eax, MIN_ROWS - 1
    jl .too_small

    mov rcx, [h_out]
    mov edx, [out_mode]
    or edx, OUT_VT_FLAGS
    call SetConsoleMode
    test eax, eax
    jz .no_tty                  ; consola sin secuencias ANSI
    mov rcx, [h_in]
    mov edx, IN_RAW_FLAGS
    call SetConsoleMode
    call GetConsoleOutputCP
    mov [out_cp], eax
    mov ecx, CP_UTF8
    call SetConsoleOutputCP

    lea rsi, [enter_seq]
    mov edx, ENTER_LEN
    call plat_write
    call game_main
    lea rsi, [leave_seq]
    mov edx, LEAVE_LEN
    call plat_write

    mov ecx, [out_cp]
    call SetConsoleOutputCP
    mov rcx, [h_in]
    mov edx, [in_mode]
    call SetConsoleMode
    mov rcx, [h_out]
    mov edx, [out_mode]
    call SetConsoleMode
    xor ecx, ecx
    call ExitProcess

.no_tty:
    lea rsi, [msg_tty]
    mov edx, MSG_TTY_LEN
    jmp .fail
.too_small:
    lea rsi, [msg_size]
    mov edx, MSG_SIZE_LEN
.fail:
    mov ebx, edx
    mov ecx, STD_ERROR
    call GetStdHandle
    mov [h_out], rax
    mov edx, ebx
    call plat_write
    mov ecx, 1
    call ExitProcess

plat_seed:
    api_begin
    lea rcx, [counter]
    call QueryPerformanceCounter
    mov eax, [counter]
    api_end

; Solo cuentan las teclas apretadas que tienen caracter. Soltar una tecla, las
; flechas, el foco y los cambios de tamano tambien llegan como eventos.
plat_key:
    api_begin
.next:
    mov rcx, [h_in]
    lea rdx, [count]
    call GetNumberOfConsoleInputEvents
    test eax, eax
    jz .none
    cmp dword [count], 0
    je .none
    mov rcx, [h_in]
    lea rdx, [record]
    mov r8d, 1
    lea r9, [count]
    call ReadConsoleInputW
    test eax, eax
    jz .none
    cmp word [record + REC_TYPE], KEY_EVENT
    jne .next
    cmp dword [record + REC_KEY_DOWN], 0
    je .next
    movzx eax, word [record + REC_CHAR]
    test eax, eax
    jz .next
    jmp .done
.none:
    xor eax, eax
.done:
    api_end

; edi = milisegundos
plat_sleep:
    api_begin
    mov ecx, edi
    call Sleep
    api_end

; rsi = buffer, edx = largo
plat_write:
    api_begin
    mov rcx, [h_out]
    mov r8d, edx
    mov rdx, rsi
    lea r9, [count]
    mov qword [rsp + 32], 0
    call WriteFile
    api_end
