# 👑 BOT MAESTRO — Paquete completo

```
BotMaestro/
├── 1-bot/        ← el bot (esto se sube al hosting)
├── 2-videos/     ← videos promocionales listos para estados, TikTok y Reels
├── 3-imagenes/   ← imágenes promocionales verticales (1080×1920)
└── LEEME.md      ← esta guía
```

---

## 🚀 Montar un bot nuevo (igual al tuyo)

1. En Cafirexos crea un servidor nuevo de **Node.js 20 o superior**.
2. Abre la carpeta `1-bot`, comprímela en ZIP, súbela en **Archivos** y dale **Descomprimir**.
   Los archivos (`index.js`, `config.js`, `package.json` y la carpeta `lib`) deben quedar **sueltos en la raíz**.
3. Abre `config.js` y quita las `//` de estas dos líneas:
   ```js
   '5215511111111',   ← número del bot nuevo
   '5215599999999',   ← tu número personal (para controlarlo)
   ```
   Respeta las comillas y la coma. Los números van con código de país y sin `+` (México: `521` + 10 dígitos).
4. En **Startup** revisa que el archivo principal sea `index.js` y dale **Iniciar**.
   La primera vez tarda 1–2 minutos instalando paquetes.
5. En la consola sale un **código de 8 caracteres** (ej. `ABCD-1234`).
   En el teléfono del bot: **WhatsApp → Dispositivos vinculados → Vincular con número de teléfono** y lo escribes.
6. Cuando diga 🟢 **Conectado**, escribe **.menu** en el chat del bot.

> Si WhatsApp rechaza el código, prueba el número sin el `1` después del `52` (ej. `529618494125`).
> Si sale "Sesión cerrada", borra la carpeta `bots/<número>/sesion` y reinicia.

---

## ➕ Agregar más números (desde WhatsApp)

```
.addbot 5215522222222
```
Te llega el código ahí mismo y lo escribes en el teléfono nuevo.
**Máximo: 10 números** por servidor (con 1 GB de RAM). Cada número tiene sus propios 10 anuncios, grupos y horarios.

| Comando | Para qué |
|---|---|
| `.bots` | Ver todos los números y su estado |
| `.reconectar 521…` | Reconectar un número |
| `.delbot 521… confirmar` | Quitar un número |
| `.addowner 521…` | Darle a un cliente control solo de su número |

---

## 📝 Primer anuncio (4 pasos)

```
.setspam 1          ← respondiendo a tu foto, video o texto
.tiempospam 1 4h
.probarspam 1       ← te llega a ti para revisar
.iniciar 1
```

## 🎛️ Comandos principales

| Anuncios | Motor | Grupos | Seguridad | Diseño |
|---|---|---|---|---|
| `.setspam` `.verspam` `.delspam` | `.iniciar` `.stop` | `.listagrupos` | `.nocturno 23:00-07:00` | `.setbotname` |
| `.tiempospam` `.horaspam` | `.probarspam` `.enviarya` | `.grupospam 1 2,5-8` | `.antiban 8 20` | `.setbotimg` |
| | `.estado` `.stats` `.logs` | `.off grupo 3` / `.on grupo 3` | `.antiban tope 12` | `.spamestilo 1-6` `.setemojispam` `.setprefijo` |

Escribe **.menu** para ver todos.

---

## 🛡️ Para no perder los números

- Intervalos de **2 h o más** y tope de **8–12 envíos por grupo al día**.
- Solo grupos donde los admins aceptan anuncios.
- Usa números dedicados al bot, no los personales.
- Todos los números del servidor salen de la misma IP: no los pongas a mandar todos al mismo tiempo.

---

## 💰 Para vender

- **Precio:** $100 MXN al mes · WhatsApp **+52 81 3254 6576**
- **Videos:** `2-videos/01-bot-personalizado-100mxn.mp4` es el más completo (personalizado, hasta 10 números, $100).
- **Flyers editables:** están en tu lienzo de diseño "Bot Maestro" en Claude (se exportan como imagen desde Compartir › Exportar).
- **Personalización por cliente:** nombre, imagen del menú, estilo, emoji, prefijo y horarios se cambian con comandos. Los **comandos con nombre propio** (ej. `.arranca` en vez de `.iniciar`) se hacen editando el código: pídelos y se arman.

---

## 🆕 Novedades v3.1

- **Menú nuevo (estilo Neón)**, todo en un solo mensaje.
- **Canal arriba de cada respuesta** del bot (sin link y sin "Reenviado"):
  `.canal https://whatsapp.com/channel/XXXX` · `.canal off` · `.canal modo tarjeta`
  (los anuncios que se mandan a los grupos NO llevan el canal, solo las respuestas a tus comandos).
- **Descargas**: `.play canción o link` (audio) y `.playvid título o link` (video).
  Usa `bin/yt-dlp` (incluido). Si YouTube bloquea la IP del hosting, el audio se busca en SoundCloud.
  Opcional: pon un `cookies.txt` de YouTube en la raíz.
- Al actualizar: sube estos archivos encima; tu carpeta `bots/` (sesiones y anuncios) no se toca.

---

## 🆕 Novedades v4 (todo configurable desde WhatsApp o el panel maestro)

- **Vencimiento por bot** (solo super-admin): `.vence +30` · `.vence 1m / 3m / 12m` · `.vence 2027-03-15` · `.vence off`. Avisa al cliente y a ti 7, 3 y 1 día antes; al vencer, los anuncios se pausan solos (nada se borra). Al renovar se reactiva solo.
- **Resumen diario** por privado a los dueños del bot: `.resumen on/off` · `.resumen 21:00` · `.resumen ya`.
- **Variantes de texto** por slot (anti-ban): `.variante 1 texto alterno` · `.variante 1 lista` · `.variante 1 borrar 2`. Alterna entre el original y las variantes en cada grupo.
- **Limpieza de grupos muertos**: `.limpiar` lista grupos que fallan 3+ veces seguidas; `.limpiar quitar` los pausa.
- **Límite de slots por cliente** (super-admin): `.limitespam 10` (o desde el panel maestro → 📦 Límite slots).
- **Respaldo automático** diario de la config de cada bot en `bots/<número>/respaldos/` (7 días). `.respaldo` lo hace al momento.
- **Panel maestro:** cada tarjeta muestra 📅 vencimiento, 📦 límite y 🩺 salud (cuánto sin recibir, enviados hoy, grupos que fallan) + botones 📅 Vence y 📦 Límite; 🔑 Revincular ya existía.
- Al actualizar: sube `lib/bot.js`, `lib/comandos.js`, `lib/web.js` encima. NO sobrescribas `config.js` (owners), `panel.json` ni `tunel.txt`.

---

## 🆕 Novedades v5

- **Cobro en los avisos:** `.setpago <texto o link>` (super-admin) se agrega a los avisos de vencimiento de todos los bots del servidor. Sin configurar, usa tu wa.me.
- **Prueba gratis:** `.vence prueba` = 48 h y máx. 3 slots. Al pasar a un plan (`.vence 1m`) se quita el límite de la prueba.
- **Precio:** `.precio 150` (o 💵 en el panel). Alimenta la tarjeta «💼 Mi negocio» del panel maestro: ingreso mensual, vencen en 30 días, vencidos y lista de próximos vencimientos.
- **Reporte de la mañana (9:00)** por WhatsApp a los super-admins: bots caídos, por vencer y vencidos de ese servidor.
- **Revincular desde WhatsApp:** `.revincular <número>` desde OTRO bot → te manda el código nuevo en el chat.
- **Restaurar respaldo:** `.restaurar` (lista) · `.restaurar 2026-10-29`. Guarda antes una copia de lo actual.
- **Mejores horas:** `.horas` (el bot cuenta cuándo se mueven tus grupos y te sugiere el `.horaspam`).
- **Unirse a grupos por link:** `.unir link1 link2…` (máx. 15 por vez, 20 por día, pausas de 45–120 s).
- **Variantes con foto/video:** responde a la imagen con `.variante 1`.
- **Vista del cliente:** su tarjeta muestra vencimiento y envíos de hoy (no ve precio).
- Al actualizar sube `lib/bot.js`, `lib/comandos.js`, `lib/web.js` y `lib/gestor.js`. NO sobrescribas `config.js`, `panel.json` ni `tunel.txt`.
- **`.porque <slot>`**: explica por qué un slot no llega a todos los grupos (pausados, solo-admins, tope diario) y por qué se cortó la última ronda.
- **Plantillas con variables** en los anuncios (texto y pie de foto): `{grupo}` `{saludo}` `{dia}` `{fecha}` `{hora}` y opciones al azar `{Hola|Qué onda|Buenas}`. Cada grupo recibe su propia versión.
- **Canal fijo arriba del menú:** el `.menu` de todos los bots sale como «Reenviado» de tu canal con botón «Ver canal» (sin link escrito; si no se puede leer el canal, tarjeta chica). No se cambia con comandos.
- **Canal del cliente en sus anuncios:** `.canal <link>` + `.canal modo tarjeta` (chica, como la del menú) · `encabezado` (línea con el nombre) · `grande`. `.canal anuncios on/off` decide si va en los envíos a grupos. El canal del creador en el `.menu` es fijo y no se cambia.
- **`.ignorar` fijo en 5:** todos los bots arrancan sin leer grupos de más de 5 miembros (los anuncios a grupos no cambian). Solo un super-admin puede cambiarlo; los dueños del cliente solo lo ven. Los bots que ya existían pasan a 5 la primera vez que cargan esta versión.
- **`.addbot <número> <tiempo>`** (super-admin, también en la consola): `1d` · `7d` · `12h` · `1m` (un mes) · `3m` · `12m` · `prueba`. El tiempo empieza a contar cuando el número se vincula. Sin tiempo = sin vencimiento. En el panel maestro el botón 📅 Vence acepta los mismos formatos.

---

## 🆕 Novedades v6

- **⬆️ Actualizar todos los servidores desde el panel maestro:** actualiza los archivos en el servidor MAESTRO y toca «Actualizar todos los servidores» (tarjeta 💼 Mi negocio). Manda el código a cada servidor conectado, lo revisa, guarda copia en `lib_backup/` y lo reinicia. Cada servidor debe tener ya esta versión (v6+) una vez a mano; después ya es remoto. Si un servidor no se levanta solo, dale Reiniciar.
- **Versión visible:** `.version` y etiqueta `🧾 vX` en cada servidor del panel (naranja = distinta a la del maestro).
- **🛠️ Mantenimiento:** botón por servidor o `.mantenimiento on/off` (pausa todos los envíos; los comandos siguen).
- **💾 Respaldo fuera del servidor:** cada día ~3:10 am te llega por WhatsApp (super-admins) un archivo `respaldo-servidor-FECHA.json` con panel.json, tunel.txt y la configuración de todos los bots. `.respaldoserver` lo manda ya. Para restaurar tras reinstalar: sube el archivo a la raíz y en la consola escribe `restaurar respaldo-servidor-FECHA.json`, luego reinicia.
- **🚨 Alerta de riesgo de baneo:** si ≥70 % de una ronda (10+ envíos) falla, pausa los envíos programados 6 h y avisa. También avisa ante cierre 403. `.reanudar` la levanta.
- **⏳ Expiración de slots:** `.expira 1 3d` (o 12h) apaga el slot solo.
- **💰 Pagos:** `.pagado 150 1m` anota el pago y renueva; `.pagos` los lista; botón 💰 en el panel; «Cobrado 30 d» en 💼 Mi negocio.
- **👁️ Enlace de solo lectura** (botón en cada bot): el cliente ve estado, vencimiento y envíos de hoy sin poder tocar nada.
- **🔐 Claves de cliente fuertes:** el panel genera 12 caracteres y exige 8+ con letras y números al cambiarlas.
- **📊 `.topgrupos`:** grupos que más rinden y los que más fallan.

## 🆕 Novedades v8.05 (sticker con audio)
- `.ss` — responde a un **video con audio** y el bot lo regresa como **sticker con sonido** (video cuadrado 512×512, primeros 12 s). WhatsApp no mete audio en stickers de verdad, por eso se manda como video cuadrado corto: se ve como sticker y suena.
- Usa el mismo `ffmpeg` de `.play`/`.playvid` (se activa solo al terminar de instalarse).

## 🆕 Novedades v7 (con vida: imágenes, gráficas, barras y guías)
- `.perfil` tarjeta en imagen (nivel, racha, slots, envíos del día, servicio y gráfica de 7 días) · `.grafica` envíos 14 días + horas con más actividad.
- `.flyer [tema 1-6] Título | línea | contacto` genera un flyer en imagen (respóndele `.setspam 1` para usarlo de anuncio) · `.plantillas` / `.plantilla N [slot]` anuncios listos.
- `.menu` ahora es corto con secciones: `.menu anuncios|motor|grupos|extras|seguridad|descargas|diseno` y `.menu todo`. Saludo por hora y nombre.
- `.tema neon|dorado|minimal|hacker` cambia el estilo del menú.
- Barras de progreso en `.vence`, `.stats`, resumen diario. Resumen diario ahora llega como imagen + gráfica de 7 días + frase del día.
- Reacciones ⏳ → ✅ / ❌ / ❓ a cada comando (`.reacciones on/off`).
- Bienvenida con guía la primera vez · `.guia [inicio|slots|grupos|cuenta|seguridad]`.
- `.logros`: niveles (Novato→Diamante), rachas y medallas con aviso al desbloquear.
- Archivos nuevos: `lib/extras.js`, `lib/graficos.js`, `lib/fuente.js` (el panel maestro ya los incluye al "Actualizar todos"). Usa `sharp` (se instala solo al reiniciar). Si no está disponible, todo responde en texto.

## 🆕 v7.1 (panel maestro)
- 🏆 Ranking de envíos de los últimos 30 días (top 10 de clientes, con barras) en la tarjeta "Mi negocio" y aviso de clientes conectados sin envíos.
- 💾 Monitor por servidor: RAM, disco, CPU y peso de datos, con barras que se ponen amarillas/rojas y aviso "Recursos al límite".

## 🆕 v7.2
- Canal del creador en el menú: el menú ya no se envía como respuesta citada (al citar, WhatsApp ocultaba el canal). La tarjeta de respaldo ahora lleva miniatura para que sí se muestre.
- `.canaltest` dice si el bot pudo leer el canal (modo encabezado "Reenviado de canal") o si usa la tarjeta, y por qué. Los errores salen en la consola como `[canal] …`.

## 🆕 v7.3
- Canal en el menú: ahora se marca el mensaje como «Reenviado» de canal (faltaba), que es lo que hace aparecer «Reenviado · nombre del canal · Ver canal».
- `.canaltest` (ver si se leyó el canal y su id) · `.canaljid 120363…@newsletter` (super-admin: poner el id a mano si el bot no logra leerlo) · `.canaljid off`.

## 🆕 v7.4
- Tarjeta del canal/grupo con foto en los anuncios a grupos: `.canal imagen` (responde a una foto) · `.canal titulo Texto` · `.canal texto Texto` · `.canal modo tarjeta|grande`. Quitar foto: `.canal imagen off`.

## 🆕 v7.5
- 6 estilos de tarjeta chica del canal: `.canal estilos` (lista) · `.canal estilo 1-6` (clásica, ubicación, etiqueta «Anuncio», fuego, check, novedades).

## 🆕 v7.6
- La tarjeta del canal usa por defecto el estilo 5 (título con ✅). Cambiar: `.canal estilo 1-6`.

## 🆕 v7.7
- `.guia` / `.guía`: guía paso a paso (3 mensajes cortos) para subir publicaciones a un slot: escribir, guardar, grupos, tiempo, probar, activar y qué hacer después. Otras: `.guia grupos|cuenta|seguridad`.

## 🆕 v7.8 (seguridad)
- Arreglo importante: antes, TODOS los bots del servidor contaban como super-admin de los demás, así que si el número de un cliente escribía `.setspam` en un grupo donde estaban otros bots, esos bots también lo ejecutaban. Ahora cada bot solo obedece a: su propio número, los owners que le asignes con `.addowner` y el super-admin (config.owners).
- Escribir desde la cuenta del propio bot ya NO es «super» en los bots de clientes (no pueden usar `.vence`, `.precio`, `.addbot`, etc.). Solo tú.

## 🆕 v7.9 (guía de hosting)
- Cada servidor crea solo el archivo **GUIA-NUEVO-BOT.md** en su raíz al arrancar (con su puerto real): crear el servidor, puerto y clave, túnel de Cloudflare, conectarlo al panel maestro, vincular número, primer anuncio y qué significa cada error al conectar.
- En el panel maestro → ➕ Conectar otro servidor: pasos nuevos (con túnel) y botón **📘 Ver guía completa** (`/guia`, solo admin).
- La consola avisa al arrancar dónde está la guía y, si no hay `tunel.txt`, qué poner en la ruta del túnel.
- Al actualizar: sube `lib/web.js` y `lib/version.js` (o usa «Actualizar todos los servidores»).

## 🆕 v7.10 (comandos «spam»)
- Todos los comandos con «slot» ahora se llaman con «spam»: `.setspam` `.verspam` `.delspam` `.tiempospam` `.horaspam` `.grupospam` `.probarspam` `.spamestilo` `.setemojispam` `.limitespam`.
- Los nombres viejos (`.setslot`, `.tiemposlot`, …) siguen funcionando para que ningún cliente se quede sin servicio, pero el menú, las guías y las respuestas ya enseñan los nuevos.
- Al actualizar: sube `lib/comandos.js`, `lib/bot.js`, `lib/extras.js`, `lib/web.js` y `lib/version.js` (o «Actualizar todos los servidores»).

## 🆕 v7.11 (canal visible para todos)
- WhatsApp ya no muestra la tarjeta del canal (modo tarjeta/grande) a los demás: solo la ven el bot y tú. Por eso en los **anuncios a grupos** ahora:
  - Canal de WhatsApp → sale como «Reenviado de *tu canal*» con botón **Ver canal** (lo ven todos).
  - Link de grupo (o `.canal modo link`) → el link va escrito al final del anuncio, tocable para todos.
- En las respuestas a tus comandos la tarjeta sigue igual.
- Modo nuevo: `.canal modo link`.
- Al actualizar: sube `lib/canal.js`, `lib/bot.js`, `lib/comandos.js`, `lib/version.js` (si no subiste la v7.10, también `lib/extras.js` y `lib/web.js`).

## 🆕 v7.12 (grupos sin link y foto del canal)
- `.canal https://chat.whatsapp.com/XXXX` → en los anuncios a grupos sale como **Invitación al grupo** nativa de WhatsApp (foto, nombre y botón **Unirse**), sin link escrito y visible para todos. Anuncios de texto: el texto va dentro de la invitación. Anuncios con foto/video: la invitación llega justo después.
- Al poner un canal o grupo, el bot descarga su **foto** y la usa en la tarjeta (modo tarjeta/grande). Volver a leerla: `.canal imagen auto`. Poner otra: responde a una foto con `.canal imagen`.
- Si ya tenías un grupo puesto de antes, vuelve a mandar `.canal <link del grupo>` para activar la invitación.
- Al actualizar: sube `lib/canal.js`, `lib/bot.js`, `lib/comandos.js`, `lib/wa.js`, `lib/version.js` (y `lib/extras.js`, `lib/web.js` si vienes de antes de la v7.10).

## 🆕 v7.13 (por qué se desconecta + GitHub)
- La consola dice **por qué** se cayó cada número, con un recuadro claro: 🚫 baneado/bloqueado (403), ⏳ baneo temporal (402, con fecha), 🔴 sesión cerrada por WhatsApp (posible revisión/soporte), 📵 dispositivo quitado desde el teléfono, 🔁 sesión abierta en otro lado, 🌐 corte de red… Siempre trae el «Detalle de WhatsApp» tal cual llegó.
- Si WhatsApp rechaza 3 envíos seguidos (restringido o límite), corta la ronda, lo marca en consola y te avisa por WhatsApp.
- El panel muestra el motivo en la tarjeta del número (🚫 … hace X).
- **GitHub:** si el servidor se instaló desde un repositorio (Cafirexos → Variables → REPOSITORIO GIT), «Actualizar todos los servidores» hace `git pull` en vez de copiar archivos, y al arrancar la consola muestra qué versión del repo tiene.

## 🆕 v7.15 (canal y grupos visibles para todos — probado con otro teléfono)
- WhatsApp **no entrega a los demás** los mensajes que llevan tarjeta (modo tarjeta/grande): ni el anuncio ni la respuesta. Por eso:
  - En **grupos** (anuncios y respuestas a comandos): canal → encabezado «Reenviado de canal · **Ver canal**»; nunca tarjeta.
  - **Link de grupo** en `.canal`: va escrito al final del anuncio y WhatsApp lo muestra como **Invitación al chat en grupo · Unirme al grupo** (es la única forma que todos ven).
  - La tarjeta solo se usa en chats privados.
- Se quitó la «invitación nativa» de la v7.12: WhatsApp tampoco la entregaba.

## 🆕 v7.16 (respuestas que no llegaban)
- La tarjeta del canal tampoco llega en chats privados: ya **nunca** se usa. Canal → encabezado «Reenviado de canal · Ver canal»; grupo → sin nada en las respuestas.
- Respuestas en privado: si el chat llega como código `@lid`, el bot responde primero al **número real** (WhatsApp a veces aceptaba el envío al @lid sin entregarlo).

## 🆕 v7.17 (Baileys 7: respuestas en privado)
- Las respuestas en chats privados salían «enviadas» pero WhatsApp las tiraba (ni el teléfono del bot las mostraba) con contactos que ya usan @lid. Es un fallo de Baileys 6.7.
- `package.json` ahora pide **Baileys 7**. Al reiniciar, Cafirexos lo instala solo (tarda 1-2 min más esa vez).
- Si después de actualizar un número no conecta, vuelve a vincularlo con `.addbot`.

## 🆕 v7.18 (slots al mismo tiempo)
- Los slots ya **no esperan en cola**: cada uno sale en cuanto le toca, aunque otro se esté enviando (arrancan con unos segundos de diferencia).
- `.estado` muestra el avance de cada slot que se está enviando (📤 enviando 35/119).
- Volver a la cola de antes: `.simultaneo off` (y `.simultaneo on` para regresar).

## 🆕 v7.19 (estadísticas que no se perdían)
- Cada envío se cuenta **en el momento** (por slot, total, hoy y gráfica de 7 días). Antes solo se sumaba al terminar la ronda: si el bot se reiniciaba o actualizaba a media ronda, esa ronda no contaba nada.
- La gráfica de 7 días de `.stats` toma el conteo de hoy, para que no salga en 0.

## 🆕 v7.20 (.avisame: reporte de cada ronda con gráfica)
- `.avisame` (por privado al bot) → cada que termina una ronda te llega una **imagen** con: % de éxito, enviados, fallos, omitidos por tope, grupos del slot, duración, próxima ronda, cómo fue la ronda de inicio a fin y los últimos 7 días. Abajo, el texto con los grupos que fallaron y si la ronda se cortó.
- `.avisame off` lo quita. Cada dueño lo activa para sí mismo.

## 🆕 v7.21 (.del, .foto, .nombrebb)
- `.del` respondiendo a un mensaje → lo borra para todos (y borra el `.del`). Solo el super-owner (en grupos y en privado). Para borrar mensajes de otros en un grupo, el bot debe ser admin.
- `.foto` respondiendo a una foto (o con la foto y el comando en el pie) → foto de perfil del bot.
- `.foto grupo` (dentro del grupo) → foto del grupo (el bot debe ser admin).
- `.nombrebb Nuevo nombre` → nombre con el que aparece el número del bot en WhatsApp (máx. 25 caracteres).

## 🆕 v7.23 (.estadobb)
- `.estadobb Tu texto` → sube un estado de texto (fondo de color al azar) al número del bot.
- Responde a una foto o video con `.estadobb` (opcional: texto después = pie) → estado con imagen/video. También sirve mandar la foto/video con `.estadobb` en el pie. Video: máx. 60 s.
- Se manda a todos los miembros de los grupos del bot; WhatsApp lo muestra a quien tenga guardado el número del bot.

## 🆕 v7.24 (servidores con GitHub siempre al día)
- Al arrancar, si el servidor está conectado a GitHub y Cafirexos no pudo bajar la versión nueva (archivos cambiados a mano o por «Actualizar todos»), el bot iguala el código a GitHub solo. Los datos (bots/, panel.json, tunel.txt) no se tocan.
- «Actualizar todos los servidores» hace lo mismo en los servidores con GitHub.

## 🆕 v7.29 (reparar «Esperando mensaje»)
- Si los mensajes del bot salen como «Esperando mensaje. Esto puede tomar tiempo», el cifrado con ese chat se dañó.
- **v8.24:** en el panel: 🩺 salud del número (0–100; si baja de 50 manda más lento 3 h y avisa), 📊 gráfica de envíos de 14 días, 📨 avisos por Telegram (el cliente pone su @; token del bot en Servidores), 🔁 número de respaldo (si lo banean, «Pasar todo a mi respaldo» con un toque), 🖼️ anuncios con foto o video subidos desde el panel.
- **v8.23:** *📱 Cambiar número* en el panel (tú y tus clientes): el número viejo se quita como un .delbot y TODO (anuncios, slots, fotos, vendedor IA, vencimiento) pasa al nuevo; luego sale el código para vincularlo.
- **v8.22 (panel y ventas):** botón *⚙️ Administrar* en el panel web (tú y tus clientes): iniciar/detener slots, cambiar cada cuánto se mandan, editar el texto, elegir grupos, enviar ya, anuncio nuevo, anti-ban, nocturno, pausa, vendedor IA y seguimiento. *.seguimiento*: a quien preguntó por privado y no compró le escribe una vez pasadas N horas. El vendedor IA ya escucha las notas de voz de los clientes (*.autoia voz on* para contestar también con audio). Tope anti-ban de fábrica: 83 envíos por grupo al día.
- **v8.22:** IA más lista: *.ia* sabe la fecha y la hora de Ciudad de México, busca en Google lo actual (precios, dólar, noticias, resultados) y pone las fuentes, recuerda la plática 3 horas (*.ia nuevo* para empezar de cero), *.ia voz …* contesta también con nota de voz, y si respondes con *.ia* a una nota de voz te la escribe y resume; a un PDF, te lo resume.
- **v8.21:** botón **📖 Guía** en el `.menu` y `.guia` con temas en lista (Empezar, Anuncios, Grupos, Cuidar tu número, Varios números, Tu cuenta, Si algo falla). En la consola también sirve `reaccion 🔥`. Los botones de copiar salen uno por mensaje (nombre y banco aparte), porque WhatsApp enseña uno solo por mensaje.
- **Botones de copiar (v8.20):** cualquier mensaje con CLABE, tarjeta o cuenta (por ejemplo el texto de `.setpago` en los avisos de vencimiento) sale con botones 📋 para copiar la CLABE, el nombre y el banco.
- **Botones (v8.19):** el `.menu` trae una lista de secciones y «Menú completo»; `.verspam N` trae ▶️ Iniciar / ⏸️ Pausar · 🧪 Probar · 🗑️ Borrar (pide confirmar); `.kicktodos` y `.delbot` se confirman con botones. Si no se ven: `.botones off` (todo vuelve a texto).
- **Calentamiento nuevo (v8.17):** al conectarse, el número ya **no se queda sin mandar**: durante el calentamiento (2 h si se acaba de vincular, 10 min tras reconexión) manda **lento, 15–20 s entre grupo y grupo** (o más lento si tu `.antiban` ya lo es). **v8.18:** se quitó el límite de 60 grupos del primer día; el calentamiento es solo el envío lento. `.calentar` dice cuánto falta · `.calentar off` lo quita.
- **Emoji de comandos** (consola): `emoji 🔥` elige el emoji con el que los bots reaccionan a los comandos de los dueños (y del propio número) y que sale al principio de cada comando en `.menu`. `emoji` muestra el actual · `emoji quitar` vuelve a ✅ y ➤. Se guarda en `emoji-cmd.txt` y aplica sin reiniciar.
- En la consola: `reparar 52XXXXXXXXXX` (o solo `reparar` para todos los números). Por WhatsApp (super-owner): `.reparar`.
- Borra solo las sesiones de cifrado (no desvincula el número, no borra slots) y reconecta; WhatsApp vuelve a crear las llaves en el siguiente mensaje.

## 🆕 v7.30 (menos «Esperando mensaje»)
- Cada número manda **un mensaje a la vez** (con 0.25 s entre uno y otro). Con slots simultáneos y reportes de `.avisame`, el bot cifraba varios mensajes para el mismo chat al mismo tiempo y a veces se cruzaban las llaves («Esperando mensaje»). Los slots siguen saliendo al mismo tiempo; solo se ordena el instante de cada envío.

## 🆕 v7.31 (barra de progreso al iniciar)
- `.iniciar N` (y `.enviarya N`): en el mismo chat aparece un mensaje con barra ▰▰▰▱▱▱, %, grupos enviados/total, éxitos, fallos y tiempo restante. El mensaje se **edita solo** (cada ~6 s) hasta llegar al 100% y al final dice cuánto tardó y a qué hora es la próxima ronda.
- Las rondas siguientes van normales, sin mensaje de progreso.

## 🆕 v7.32 (IA con Google Gemini)
- `.iakey CLAVE` (super-owner): guarda la clave de Gemini en `gemini.txt` (no se sube a GitHub; el mensaje con la clave se borra). Sácala en aistudio.google.com/apikey.
- `.ia pregunta` → responde (conoce tus slots y estadísticas; si respondes a un mensaje, lo toma en cuenta).
- `.ia anuncio descripción` → escribe un anuncio listo; respóndelo con `.setspam N` para guardarlo.
- `.ia variantes N [cantidad]` → 5 (o las que pidas, máx. 10) versiones del anuncio del slot N; el bot las rota en cada envío.
- `.autoia info …` (precios y reglas) + `.autoia on/off` → vendedor que contesta solo a clientes por privado; si alguien quiere comprar o pide una persona, te avisa.
- `.autoia pago (datos)` → la cuenta para cobrar. La IA da *solo* esa y nunca las viejas que vengan en la info. `.autoia pago borrar` para quitarla.
- Sin límite de uso en el bot. Si Google se queda sin saldo/cuota o la clave falla: «🤖 La IA no está disponible. Vuelve a pagarme, no seas jochis 😒». La autorespuesta en ese caso no contesta nada (y avisa en consola).

## 🆕 v7.34 (IA para todos los servidores, sola)
- Pon `.iakey` **una vez** en un bot de tu servidor **maestro**: el panel maestro le pasa la clave a todos los servidores conectados.
- Servidores nuevos: al conectarlos en el panel maestro reciben la clave solos. Además el maestro la vuelve a repartir al arrancar, después de «Actualizar todos» y cada 6 h (por si se reinstaló alguno).
- Todos los números de cada servidor comparten la IA.

## 🔑 Clave de IA desde GitHub
- En el repo (privado) crea el archivo `gemini.txt` en la raíz con tu clave de Gemini. Todos los servidores conectados a GitHub la bajan solos al reiniciar.
- Orden de prioridad: variable GEMINI_API_KEY → config.geminiKey → gemini.txt (el de GitHub, o el que deja `.iakey` / el panel maestro).

## 🆕 v7.36 (IA cuando Google está saturado)
- Si Gemini responde «high demand / saturado», el bot reintenta y cambia solo de modelo (flash-latest → 2.5-flash → flash-lite…). Si todos están llenos, contesta en español: «La IA de Google está saturada en este momento. Intenta en un minuto.»

## 🆕 v7.37 (IA: formato de WhatsApp y flyers)
- Las respuestas de la IA ya usan *negritas* de WhatsApp (sin `**` ni líneas `***`).
- `.ia flyer descripción` (o cualquier `.ia` que pida flyer/cartel/banner/imagen) → la IA escribe título, subtítulo, pie y el texto del anuncio; el bot arma la imagen. Si tu cuenta de Google tiene facturación, la imagen la hace la IA de Gemini; si no, el diseñador del bot con el tema que elija la IA. Respóndela con `.setspam N` para usarla.

## 🆕 v7.38 (flyers neón)
- `.ia flyer …` ahora arma un flyer vertical estilo neón: etiqueta arriba, título grande con brillo y degradado, lista de beneficios/precios con ✔, sello de precio, botón de llamada a la acción y 6 combinaciones de color que elige la IA según el producto. Todo se ajusta solo para que quepa.

## 🆕 v7.39 (flyers con ilustración y ChatGPT)
- `.ia flyer …` usa la mejor opción disponible:
  1. **ChatGPT** (si pusiste `.openaikey`): dibuja el flyer completo, como en la app de ChatGPT.
  2. **Gemini «Nano Banana»** (si tu cuenta de Google tiene facturación).
  3. **Gratis**: una IA gratuita dibuja una ilustración 3D del producto (sin texto) y el bot pone encima título, beneficios, sello de precio y botón.
- `.openaikey sk-…` (super-owner) guarda la clave de ChatGPT en `openai.txt` (también puede ir en GitHub). ChatGPT también es respaldo de `.ia` cuando Gemini está saturado o sin saldo.

## 🆕 v7.40 (cuota gratis de Gemini)
- Cuando un modelo de Gemini se queda sin cuota gratis (error 429), el bot prueba los demás (flash, flash-lite, 2.0, gemma…), que tienen cuotas separadas. Solo si TODOS están agotados dice «Vuelve a pagarme, no seas jochis».
- `.ia flyer` sale aunque no haya IA de texto: usa tu propio texto (título, puntos y precio) y la ilustración gratis.

## 🆕 v7.41 (.unirse)
- `.unirse link1 link2 …` (o respondiendo a un mensaje con links) → entra a los grupos en segundo plano, con 45–120 s entre uno y otro (máx. 15 por vez y 20 por día para cuidar el número). Alias: `.unir`, `.join`, `.entrar`.
- Al terminar te dice el **nombre** de cada grupo y el resultado: ✅ entró, ☑️ ya estaba, ❌ link vencido / revocado / grupo lleno / pide aprobación. Si WhatsApp pide esperar, se detiene solo.

## 🆕 v7.42 (lista de grupos)
- La lista de grupos se guarda: al reiniciar el bot ya la tiene (antes decía «0 grupos» hasta que WhatsApp contestaba).
- Si WhatsApp tarda más de 75 s en dar la lista (pasa con cientos de grupos), se usa la guardada en vez de quedarse en ⏳.

## 🆕 v7.44 (.unirse con barra de avance)
- `.unirse` muestra un solo mensaje que se va editando: barra ▰▰▱▱ con %, links hechos/total, ✅ entró / ❌ falló, tiempo, cuántos segundos faltan para el siguiente y los últimos resultados con el nombre de cada grupo. Al final dice cuántos grupos tiene ahora.

## 🆕 v7.45 (.off grupo dentro del grupo)
- Escribe `.off grupo` (o solo `.off`) **dentro de un grupo** → ese grupo deja de recibir anuncios del bot. `.on grupo` ahí mismo lo reactiva. Ya no hace falta el número de `.listagrupos`.
- Desde el privado sigue funcionando `.off grupo 3` / `.on grupo 1,4-6` / `.on grupo todos`.

## 🆕 v7.46 (.modo: mencionar a todos sin @)
- `.modo 1 on` → cada envío del slot 1 menciona a todos los miembros del grupo (les llega la notificación como mención) sin que aparezca ningún @ en el texto y sin que el bot sea admin. `.modo 1 off` lo quita. También `.modo todo on/off` o `.modo 1,3 on`.
- `.modo` solo muestra qué slots lo tienen activo.

## 🆕 v7.47 (comandos en grupos grandes)
- El filtro que no lee grupos grandes (para ahorrar) también tiraba tus comandos. Ahora los mensajes del propio bot y de los dueños **siempre** se leen, en cualquier grupo: `.off grupo`, `.on grupo`, `.ia`, etc. funcionan en todos los grupos. Los mensajes de los demás en grupos grandes se siguen ignorando como antes.

## 🆕 v7.48 (rondas que se reanudan solas)
- El bot guarda qué grupos ya recibieron el anuncio en la ronda en curso. Si se reinicia o se desconecta a media ronda (actualización, caída del hosting…), al volver a conectar **continúa la ronda donde se quedó**, sin repetir esos grupos (si la ronda tiene menos de 6 h).
- Si la ronda se cortó a propósito (`.stop`, riesgo de baneo, restricción) no se reanuda.

## 🆕 v7.49 (una sola respuesta por comando)
- Si en un grupo hay varios bots del mismo servidor, un comando lo contesta **uno solo**. Si escribes desde el teléfono de uno de tus bots, contesta ese bot y los demás se callan.

## 🆕 v7.54 (.ia con fotos)
- Responde a una foto (o captura) con `.ia` → la IA te dice qué hay / te resume la conversación. Puedes pedir algo específico: `.ia ¿quién tiene la razón?`, `.ia saca los números de teléfono`, etc. También sirve mandar la foto con `.ia` en el pie.

## 🆕 v7.58 (.ia sobre mensajes de texto)
- Responde a cualquier mensaje de texto con `.ia resumen` → te resume ese mensaje. También: `.ia qué le contesto`, `.ia ¿es buena oferta?`, `.ia tradúcelo`, etc. La IA trabaja sobre el mensaje citado, no sobre tu bot.

## 🆕 v7.58 (.ia sobre mensajes de texto)
- Responde a cualquier mensaje de texto con `.ia resumen` → te resume ese mensaje. También: `.ia qué le contesto`, `.ia ¿es buena oferta?`, `.ia tradúcelo`, etc. La IA trabaja sobre el mensaje citado, no sobre tu bot.

## 🆕 v7.60 (.reanudar a una hora)
- `.reanudar 1 5pm` → el slot 1 arranca a las 5 pm (hora de México) y luego sigue su intervalo. También `17:30`, `5:30pm`, `mañana 9am`, `ahora`, y `.reanudar todo 8pm` o `.reanudar 1,3 6pm`.
- `.reanudar` solo (sin nada) sigue quitando la pausa por riesgo de baneo.
- `.stop todo` ya solo lista los slots que estaban activos.

## 🆕 v7.61 (estilo «Estado»)
- `.estiloestado on` → cada anuncio sale como respuesta a un estado tuyo: arriba aparece «Tu nombre • Estado», un 📍 con tu texto y tu foto de perfil. `.estiloestado texto Clandes Shop 💎` cambia el texto. `.estiloestado off` lo quita.
- Usa tu propio número/nombre (no el de WhatsApp oficial).

## 🆕 v7.62 (.pausa)
- `.pausa 2h` / `.pausa 30m` / `.pausa hasta 8am` / `.pausa hasta mañana 9am` → no sale ningún anuncio hasta esa hora (hora de México); si había una ronda a medias se detiene y al terminar la pausa sigue donde se quedó. `.pausa off` la quita. `.pausa` solo dice hasta cuándo.


---

## 🛒 Vender con tu tienda web (clandesshop.com)

Cada número del bot se puede conectar a **una tienda**. Así el vendedor IA (solo por privado; en grupos no contesta nada) usa tu **catálogo, precios y stock reales** y ve el **saldo y los pedidos reales** de cada cliente.

1. En el panel de tu tienda: **☰ → Bot spam → generar llave** (hasta 2 bots por tienda; empieza con `bk_spam_`).
2. En el chat del bot: `.llave_tienda_spam bk_spam_…` (el mensaje con la llave se borra solo).
3. Enciende el vendedor: `.autoia on`.

Cómo vende:
- El cliente confirma qué quiere → el bot le manda el total y una **referencia de pago**.
- **Solo cuando el pago se confirma** (aviso del banco, o tú lo apruebas en tu panel → **Recargas**) el bot compra en la tienda y le entrega solito.
- Si el cliente ya tiene saldo en la tienda, se le entrega al instante.
- Sin pago confirmado **no se entrega nada**, aunque mande captura.

| Comando | Para qué |
|---|---|
| `.llave_tienda_spam` | Ver si está conectado y quién espera pago |
| `.llave_tienda_spam bk_spam_…` | Conectar este número a tu tienda |
| `.llave_tienda_spam off` | Desconectar |

### Pedidos: cancelar y aprobar en Telegram
- `.pedidos` → los pedidos por entregar (🟡), los que estás haciendo tú (🔵) y las compras de la tienda (⏳ esperan pago · 📦 ya pagaron, esperan tu OK).
- `.cancelar N` (o `.cancelar #N`) → el bot ya no lo entrega solo, lo haces tú. Al cliente le dice: «Pedido en proceso, espere un momento por favor». Luego `.entregado N`.
- `.aprobar on/off` → (prendido de fábrica) antes de entregar algo te llega a tu Telegram de la tienda con «✅ Entregar» / «✋ Lo hago yo». Los pedidos a mano llegan con «✅ Ya lo entregué» y el bot le avisa al cliente.

## 🆕 v7.90 (carpeta del bot que desaparecía)
- Arreglo: `.setspam` con foto/video daba «ENOENT: no such file or directory … /media/…» cuando la carpeta del número se había borrado (limpieza del hosting, etc.). Ahora el bot vuelve a crear su carpeta al guardar anuncios, configuración y sesión.
- Al actualizar: sube `lib/bot.js`, `lib/comandos.js`, `lib/canal.js`, `lib/gestor.js`, `lib/version.js` (o «Actualizar todos los servidores»).

## 🆕 v7.91 (números que se desconectaban al vincularlos)
- Si un número recién vinculado manda de golpe a cientos de grupos, WhatsApp cierra la sesión («Sesión cerrada desde el teléfono»). Ahora:
  - **Calentamiento:** 2 h sin rondas después de vincular con código y 10 min después de una reconexión normal. `.calentar` dice cuánto falta · `.calentar off` lo quita.
  - **Primer día:** máximo 60 grupos por ronda durante las primeras 24 h después de vincular.
- Al actualizar: sube `lib/bot.js`, `lib/comandos.js`, `lib/version.js` (o «Actualizar todos los servidores»).

## 🆕 v7.92 (relay del proveedor 3 dentro del panel maestro)
- El servidor del panel maestro también puede ser el **relay del proveedor 3** (mismo puerto, ruta `/co/…`). Crea `llave.txt` con la llave `co_live_…` y reinicia: la consola muestra la IP (para registrarla), la dirección del relay y el secreto (una sola vez). Secreto nuevo: crea `nuevo-secreto.txt` y reinicia. La llave queda en `relay.json` (no va a GitHub ni a los respaldos).
- `restaurar respaldo-servidor-FECHA.json panel` → restaura solo panel.json, túnel y pago (sin crear los bots). Sirve para mover el panel maestro a otro servidor.

## 🆕 v7.93
- `.calentar` ahora también dice cuántas horas le quedan al límite de 60 grupos del primer día, y `.calentar off` quita las dos cosas (espera y límite).

## 🆕 v7.94 (seguridad)
- La clave del panel ya no sale completa en la consola (se ve como `th••••ab`). Para verla escribe **clave** en la consola.
- El secreto del relay del proveedor 3 ya no se imprime: queda en el archivo `secreto-relay.txt` (Archivos del servidor) y ese archivo se borra solo a los 30 minutos.

## 🆕 v8.03
- El vendedor IA recibe el **link exacto** de tu tienda conectada y lo copia tal cual (antes a veces lo escribía sin guiones: /serviciosvip).

## 🆕 v8.02
- Si el cliente termina comprando **él mismo en la web** lo que el bot le cotizó, el bot lo detecta (en ~2 min), deja de esperar ese pago y lo quita de *Compras de la tienda esperando pago*. Ya no le dice después "no me llegó el pago".

## 🆕 v8.01
- `.entregado` acepta `#43` o `N43`, y si el número es una **compra de la tienda web esperando pago** te dice qué hacer (aprobar la referencia en Panel → Recargas, o `.cancelar` para hacerlo tú).

## 🆕 v8.00
- **Límite de WhatsApp ya no tira la ronda:** si WhatsApp frena por velocidad (rate-overlimit), el bot espera 15 min y sigue con los grupos que faltaron (si vuelve a pasar: 30 y luego 60 min). Antes se perdían hasta la siguiente ronda. Si es *número restringido*, sí se corta como antes.

## 🆕 v7.99
- **Vendedor IA ya no interrumpe la venta con la cuenta web:** solo pregunta "¿ya tienes cuenta en la tienda?" cuando el cliente ya terminó su compra (o si pregunta por su saldo/pedidos), y no confunde el "sí" de comprar con un "sí" a la cuenta.

## 🆕 v7.98
- **`.autoia recuperar todo`**: junta la información del vendedor IA de todos los respaldos sin repetir; lo más nuevo queda abajo (si hay precios repetidos, manda el más reciente).

## 🆕 v7.97
- **`.autoia deshacer`**: regresa la información anterior del vendedor IA (por si usaste `.autoia info` y se reemplazó todo).
- **`.autoia recuperar`**: muestra cuánta información había en cada respaldo diario; `.autoia recuperar 2026-11-21` la regresa (solo la info, lo demás no cambia).
- `.autoia info` ahora avisa cuando reemplaza una información grande.

## 🆕 v7.96
- **Vendedor IA ya no contesta dos veces** cuando el cliente manda varios mensajes seguidos: si todavía le está contestando, espera a terminar y luego responde lo nuevo (ya viendo lo que le dijo).
- **Un solo precio por producto:** si el producto está en tu tienda conectada, siempre usa el precio de la tienda (aunque en `.autoia info` tengas otro) y no le da dos precios distintos al mismo cliente.

## 🆕 v7.95
- Arreglo: `.setslot` respondiendo a una foto/video daba «No valid media URL or directPath present in message». Ahora el bot usa el mensaje original (los guarda al recibirlos) o le pide a WhatsApp que lo vuelva a subir.
