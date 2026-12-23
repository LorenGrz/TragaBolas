; Pantallas de texto. Los textos y el arte ASCII son del juego original:
; https://github.com/MarSiscovich/AssemblyPlay
; Formato: lineas terminadas en LF y un 0 al final. Maximo 24 filas de 80 columnas.

%macro line 1
    db %1, 10
%endmacro

%macro blank 1
    times %1 db 10
%endmacro

screen_menu:
    blank 2
    line "          ______                             ____        __"
    line "         /_  __/________ _____ _____ _      / __ )____  / /___ ______"
    line "          / / / ___/ __ `/ __ `/ __ `/_____/ __  / __ \/ / __ `/ ___/"
    line "         / / / /  / /_/ / /_/ / /_/ /_____/ /_/ / /_/ / / /_/ (__  )"
    line "        /_/ /_/   \__,_/\__, /\__,_/     /_____/\____/_/\__,_/____/"
    line "                       /____/"
    blank 1
    line "                      COCODRILO QUE DUERME ES CARTERA"
    blank 3
    line "                             PULSE 1 PARA JUGAR"
    blank 1
    line "                         PULSE 2 PARA INSTRUCCIONES"
    blank 1
    line "                            PULSE 3 PARA CREDITOS"
    blank 1
    line "                         PULSE 4 PARA SALIR DEL JUEGO"
    db 0

screen_instructions:
    blank 1
    line "   ___               _                            _"
    line "  |_ _|  _ _    ___ | |_   _ _   _  _   __   __  (_)  ___   _ _    ___   ___"
    line "   | |  | ' \  (_-< |  _| | '_| | || | / _| / _| | | / _ \ | ' \  / -_) (_-<"
    line "  |___| |_||_| /__/  \__| |_|    \_,_| \__| \__| |_| \___/ |_||_| \___| /__/"
    blank 3
    line "      - EL COCODRILO SE MUEVE CON LAS TECLAS: ('A','D')"
    line "      - El OBJETIVO ES: Comer la mayor cantidad de bolainas"
    line "      - Vas a perder una vida si se te cae una suculenta."
    line "      - Si se te cae la pelota fuiste, sos cartera lacoste"
    line "      - En el juego presione 'P' para ir al menu de pausa."
    blank 9
    line "!INGRESE CUALQUIER NUMERO PARA VOLVER AL MENU!"
    db 0

screen_credits:
    blank 1
    line "                            _   _   _"
    line "    ___   _ __    ___    __| | (_) | |_    ___    ___"
    line "   / __| | '__|  / _ \  / _` | | | | __|  / _ \  / __|  o"
    line "  | (__  | |    |  __/ | (_| | | | | |_  | (_) | \__ \  o"
    line "   \___| |_|     \___|  \__,_| |_|  \__|  \___/  |___/"
    blank 3
    line "      -Martina (la jefa) Siscovich"
    line "      -Santiago (el amante de microsoft) Rodriguez"
    line "      -Lorenzo (el proplayer de osu) Graizzaro"
    line "      -Damian (el alcoholico) Cabral"
    line "      -Agustin (el esclavo del mac) Lopez"
    line "      -Julian (el desamparado) Barberis"
    blank 7
    line "!INGRESE CUALQUIER NUMERO PARA VOLVER AL MENU!"
    db 0

screen_pause:
    blank 2
    line "     ________ _______ _____  ____________________"
    line "     ___  __ \___    |__  / / /__  ___/___  ____/"
    line "     __  /_/ /__  /| |_  / / / _____ \ __  __/"
    line "     _  ____/ _  ___ |/ /_/ /  ____/ / _  /___"
    line "     /_/      /_/  |_|\____/   /____/  /_____/"
    blank 4
    line "       1: RESUME"
    blank 1
    line "       2: RETRY"
    blank 1
    line "       3: MAIN MENU"
    db 0

screen_gameover:
    blank 2
    line "                 _______      ___      .___  ___.  _______"
    line "                /  _____|    /   \     |   \/   | |   ____|"
    line "               |  |  __     /  ^  \    |  \  /  | |  |__"
    line "               |  | |_ |   /  /_\  \   |  |\/|  | |   __|"
    line "               |  |__| |  /  _____  \  |  |  |  | |  |____"
    line "                \______| /__/     \__\ |__|  |__| |_______|"
    blank 1
    line "                 ______   ____    ____  _______ .______"
    line "                /  __  \  \   \  /   / |   ____||   _  \"
    line "               |  |  |  |  \   \/   /  |  |__   |  |_)  |"
    line "               |  |  |  |   \      /   |   __|  |      /"
    line "               |  `--'  |    \    /    |  |____ |  |\  \----."
    line "                \______/      \__/     |_______|| _| `._____|"
    blank 2
    line "       2: RETRY"
    blank 1
    line "       3: MAIN MENU"
    db 0
