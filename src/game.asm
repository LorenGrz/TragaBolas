; TragaBolas: todo el juego, sin nada del sistema operativo.
;
; La fisica usa las coordenadas del original (320x200). Recien al dibujar se pasa
; a celdas: una columna son 4 px y media fila son 25/6 px.
;
; Interfaz con la plataforma (linux.asm / windows.asm):
;   plat_seed  -> eax = semilla
;   plat_key   -> eax = tecla, 0 si no hay ninguna (nunca bloquea)
;   plat_sleep    edi = milisegundos
;   plat_write    rsi = buffer, edx = largo
; Conservan rbx, rbp y r12-r15. Los demas registros se pierden.

bits 64
default rel

global game_main
extern plat_seed, plat_key, plat_sleep, plat_write

COLS            equ 80
ROWS            equ 24

TICK_MS         equ 55          ; el reloj del DOS avanza cada ~55 ms
MENU_POLL_MS    equ 20
KEY_CTRL_C      equ 3

FIELD_W         equ 320
FIELD_H         equ 200
MARGIN          equ 6
BALL_SIZE       equ 4
BALL_MIN_X      equ MARGIN
BALL_MAX_X      equ FIELD_W - BALL_SIZE - MARGIN
BALL_MAX_Y      equ FIELD_H - BALL_SIZE - MARGIN
BALL_START_X    equ 160
BALL_START_Y    equ 5
BALL_RESPAWN_Y  equ 10
SPEED_X         equ 5
SPEED_Y         equ 2

CROC_W          equ 31
CROC_H          equ 19
CROC_Y          equ 177
CROC_STEP       equ 18
CROC_MIN_X      equ MARGIN
CROC_MAX_X      equ FIELD_W - MARGIN - CROC_W
CROC_START_X    equ 144
CROC_ROW        equ 21
CROC_CELLS      equ 8

SCORE_MAX       equ 999
HUD_COL         equ 58

; Celdas que no son ASCII: indices en la tabla glyphs.
G_UPPER         equ 1
G_LOWER         equ 2
G_HEART         equ 3

; Lo que devuelve play.
PLAY_PAUSED     equ 1
PLAY_LOST       equ 2
PLAY_QUIT       equ 3

%macro text 2+
%1:     db %2
%1_len  equ $ - %1
%endmacro

section .data

%include "screens.inc"

; 2026 = salida sincronizada: la terminal muestra el frame entero de una vez.
; Las que no lo soportan lo ignoran.
text sync_on,   27, "[?2026h"
text sync_off,  27, "[?2026l"
color_menu:     db 27, "[92;40m"
color_game:     db 27, "[97;40m"
COLOR_LEN       equ $ - color_game

glyphs:         db 0, 0, 0
                db 0xE2, 0x96, 0x80     ; medio bloque superior
                db 0xE2, 0x96, 0x84     ; medio bloque inferior
                db 0xE2, 0x99, 0xA5     ; corazon

hud_score:      db "SCORE: ", 0
hud_lives:      db G_HEART, " x1", 0

croc_sprite:    times CROC_CELLS db G_UPPER
                db 10, " (o  o) "
                db 10, " \VvvV/ ", 0

section .bss

rng:            resd 1
score:          resd 1
ball_x:         resd 1
ball_y:         resd 1
speed_x:        resd 1
croc_x:         resd 1
frame:          resb COLS * ROWS
; Peor caso: 3 bytes por celda, 8 por fila para el cursor, y color y sincronizacion.
out_buf:        resb COLS * ROWS * 3 + ROWS * 8 + 64

section .text

; ---------------------------------------------------------------- flujo

game_main:
    push rbx
    call plat_seed
    or eax, 1                   ; xorshift se traba en 0
    mov [rng], eax

.menu:
    lea rsi, [screen_menu]
    call show_screen
.menu_key:
    call wait_key
    cmp eax, '1'
    je .new_game
    cmp eax, '2'
    je .instructions
    cmp eax, '3'
    je .credits
    cmp eax, '4'
    je .quit
    cmp eax, KEY_CTRL_C
    je .quit
    jmp .menu_key

.instructions:
    lea rsi, [screen_instructions]
    jmp .info
.credits:
    lea rsi, [screen_credits]
.info:
    call show_screen
    call wait_key
    cmp eax, KEY_CTRL_C
    je .quit
    jmp .menu

.new_game:
    call reset_game
.play:
    call play
    cmp eax, PLAY_QUIT
    je .quit
    cmp eax, PLAY_LOST
    je .lost

    lea rsi, [screen_pause]
    call show_screen
.pause_key:
    call wait_key
    cmp eax, '1'
    je .play
    cmp eax, '2'
    je .new_game
    cmp eax, '3'
    je .menu
    cmp eax, KEY_CTRL_C
    je .quit
    jmp .pause_key

.lost:
    lea rsi, [screen_gameover]
    call show_screen
.lost_key:
    call wait_key
    cmp eax, '2'
    je .new_game
    cmp eax, '3'
    je .menu
    cmp eax, KEY_CTRL_C
    je .quit
    jmp .lost_key

.quit:
    pop rbx
    ret

; Espera una tecla. -> eax
wait_key:
    call plat_key
    test eax, eax
    jnz .done
    mov edi, MENU_POLL_MS
    call plat_sleep
    jmp wait_key
.done:
    ret

; ---------------------------------------------------------------- partida

reset_game:
    mov dword [score], 0
    mov dword [ball_x], BALL_START_X
    mov dword [ball_y], BALL_START_Y
    mov dword [speed_x], SPEED_X
    mov dword [croc_x], CROC_START_X
    ret

; Corre la partida hasta que se pausa, se pierde o se sale. -> eax = PLAY_*
play:
.tick:
    call handle_input
    test eax, eax
    jnz .done
    call move_ball
    test eax, eax
    jnz .done
    call draw_game
    mov edi, TICK_MS
    call plat_sleep
    jmp .tick
.done:
    ret

; Vacia el teclado y aplica un solo movimiento por tick, el de la ultima tecla.
; Asi la repeticion del teclado no acelera al cocodrilo ni deja teclas en cola.
; -> eax = 0, PLAY_PAUSED o PLAY_QUIT
handle_input:
    push rbx
    xor ebx, ebx                ; desplazamiento de este tick
.next:
    call plat_key
    test eax, eax
    jz .apply
    cmp eax, KEY_CTRL_C
    je .quit
    or eax, 0x20                ; a minuscula
    cmp eax, 'a'
    je .left
    cmp eax, 'd'
    je .right
    cmp eax, 'p'
    jne .next
    mov eax, PLAY_PAUSED
    pop rbx
    ret
.quit:
    mov eax, PLAY_QUIT
    pop rbx
    ret
.left:
    mov ebx, -CROC_STEP
    jmp .next
.right:
    mov ebx, CROC_STEP
    jmp .next
.apply:
    add ebx, [croc_x]
    mov eax, CROC_MIN_X
    cmp ebx, eax
    cmovl ebx, eax
    mov eax, CROC_MAX_X
    cmp ebx, eax
    cmovg ebx, eax
    mov [croc_x], ebx
    xor eax, eax
    pop rbx
    ret

; Mueve la pelota, rebota en los costados y resuelve si la atrapo.
; -> eax = 0 o PLAY_LOST
move_ball:
    mov eax, [ball_x]
    add eax, [speed_x]
    cmp eax, BALL_MIN_X
    jge .not_left
    mov eax, BALL_MIN_X
    neg dword [speed_x]
.not_left:
    cmp eax, BALL_MAX_X
    jle .not_right
    mov eax, BALL_MAX_X
    neg dword [speed_x]
.not_right:
    mov [ball_x], eax

    mov ecx, [ball_y]
    add ecx, SPEED_Y
    mov [ball_y], ecx
    cmp ecx, BALL_MAX_Y
    jg .lost

    ; Rectangulos que se pisan: pelota contra cocodrilo.
    mov edx, [croc_x]
    lea r8d, [rax + BALL_SIZE]
    cmp r8d, edx
    jle .miss
    add edx, CROC_W
    cmp eax, edx
    jge .miss
    lea r8d, [rcx + BALL_SIZE]
    cmp r8d, CROC_Y
    jle .miss
    cmp ecx, CROC_Y + CROC_H
    jge .miss
    call catch_ball
.miss:
    xor eax, eax
    ret
.lost:
    mov eax, PLAY_LOST
    ret

; Suma un punto, acelera y larga otra pelota desde una columna al azar.
catch_ball:
    mov eax, [score]
    cmp eax, SCORE_MAX
    jae .scored
    inc eax
    mov [score], eax
.scored:
    ; Acelera en el sentido en que viene, sea cual sea el signo.
    mov eax, [speed_x]
    cdq
    or edx, 1                   ; -1 o 1
    add eax, edx
    mov [speed_x], eax

    call random
    xor edx, edx
    mov ecx, BALL_MAX_X - BALL_MIN_X + 1
    div ecx
    add edx, BALL_MIN_X
    mov [ball_x], edx
    mov dword [ball_y], BALL_RESPAWN_Y
    ret

; xorshift32. -> eax
random:
    mov eax, [rng]
    mov ecx, eax
    shl ecx, 13
    xor eax, ecx
    mov ecx, eax
    shr ecx, 17
    xor eax, ecx
    mov ecx, eax
    shl ecx, 5
    xor eax, ecx
    mov [rng], eax
    ret

; ---------------------------------------------------------------- dibujo

; rsi = pantalla de texto
show_screen:
    call clear_frame
    xor edi, edi
    call draw_text
    lea rsi, [color_menu]
    jmp present

draw_game:
    call clear_frame

    ; La pelota ocupa media celda, asi baja de a medias filas.
    imul eax, [ball_y], 6
    xor edx, edx
    mov ecx, 25
    div ecx                     ; eax = media fila
    mov ecx, eax
    and ecx, 1                  ; 0 = mitad de arriba, 1 = mitad de abajo
    shr eax, 1
    imul eax, eax, COLS
    mov edx, [ball_x]
    shr edx, 2
    add eax, edx
    lea rdx, [frame]
    add ecx, G_UPPER
    mov [rdx + rax], cl

    lea rsi, [croc_sprite]
    mov edi, [croc_x]
    shr edi, 2
    add edi, CROC_ROW * COLS
    call draw_text

    ; El puntaje va al final para que la pelota no lo tape.
    lea rsi, [hud_score]
    mov edi, 1 * COLS + HUD_COL
    call draw_text              ; deja edi despues del texto
    mov eax, [score]
    call draw_number
    lea rsi, [hud_lives]
    mov edi, 2 * COLS + HUD_COL
    call draw_text

    lea rsi, [color_game]
    jmp present

clear_frame:
    push rsi
    lea rdi, [frame]
    mov ecx, COLS * ROWS
    mov al, ' '
    rep stosb
    pop rsi
    ret

; Copia un texto terminado en 0. Un LF baja a la fila siguiente, misma columna inicial.
; rsi = texto, edi = celda. -> edi = celda siguiente al ultimo caracter
draw_text:
    lea rdx, [frame]
    mov ecx, edi                ; inicio de la fila actual
.next:
    movzx eax, byte [rsi]
    inc rsi
    test eax, eax
    jz .done
    cmp eax, 10
    je .newline
    mov [rdx + rdi], al
    inc edi
    jmp .next
.newline:
    add ecx, COLS
    mov edi, ecx
    jmp .next
.done:
    ret

; Escribe eax (0-999) con tres digitos en la celda edi.
draw_number:
    lea rsi, [frame]
    add rsi, rdi
    mov ecx, 10
    mov edi, 2
.next:
    xor edx, edx
    div ecx
    add edx, '0'
    mov [rsi + rdi], dl
    dec edi
    jns .next
    ret

; Arma el frame completo y lo manda en una sola escritura. No borra la pantalla:
; cada celda se pisa con su valor nuevo, por eso no parpadea.
; rsi = color
present:
    push rbx
    mov rbx, rsi
    lea rdi, [out_buf]
    lea rsi, [sync_on]
    mov ecx, sync_on_len
    rep movsb
    mov rsi, rbx
    mov ecx, COLOR_LEN
    rep movsb

    lea rsi, [frame]
    lea r9, [glyphs]
    mov r8d, 1                  ; fila, desde 1
.row:
    ; ESC [ ff ; 1 H
    mov word [rdi], 0x5B1B
    mov eax, r8d
    xor edx, edx
    mov ecx, 10
    div ecx
    add eax, '0'
    add edx, '0'
    mov [rdi + 2], al
    mov [rdi + 3], dl
    mov dword [rdi + 4], ';1H'
    add rdi, 7

    mov ecx, COLS
.cell:
    movzx eax, byte [rsi]
    inc rsi
    cmp eax, G_HEART
    jbe .glyph
    mov [rdi], al
    inc rdi
    dec ecx
    jnz .cell
    jmp .row_done
.glyph:
    lea eax, [rax + rax * 2]
    movzx edx, word [r9 + rax]
    mov [rdi], dx
    movzx edx, byte [r9 + rax + 2]
    mov [rdi + 2], dl
    add rdi, 3
    dec ecx
    jnz .cell
.row_done:
    inc r8d
    cmp r8d, ROWS
    jbe .row

    lea rsi, [sync_off]
    mov ecx, sync_off_len
    rep movsb

    lea rsi, [out_buf]
    mov rdx, rdi
    sub rdx, rsi
    call plat_write
    pop rbx
    ret
