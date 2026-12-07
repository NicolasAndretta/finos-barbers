# El pase de los arreglos de la revisión del 06/12

> Para Nico. Rama `retoque/arreglos-del-pase`. Sale de `main` tal como quedó después del pase del
> 06/12 (`5a044c0`). **No lleva migraciones** ni variables nuevas: es solo publicar.
>
> **Tiempo:** 5 minutos, más el chequeo en el celu.

## 1. Para qué

Son las tres cosas que aparecieron al revisar en vivo el 06/12:

1. **El link del turno no dejaba pagar la seña.** Si el cliente salía de la pantalla de la reserva
   sin pagar, después el link decía "Falta la seña" y no había forma de pagarla. Un cliente que no
   puede pagar es un turno que el local no sabe si va a venir.
2. **En el celu, el encabezado del panel tapaba los modales** ("Nueva Reserva" y el detalle del
   calendario): no se veía el título ni la ✕.
3. **La lista de turnos decía "Seña pendiente" en turnos cancelados** que nunca se pagaron. Confunde:
   parece que hay plata por cobrar.

## 2. Qué trae

- **El link del turno, con la seña pendiente**, muestra cómo pagarla, con el método que eligió al
  reservar:
  - **Mercado Pago** (si el local cobra con Mercado Pago): el botón **"Pagar la seña de $X con
    Mercado Pago"** arma un cobro nuevo. A la vuelta, el turno queda confirmado (lo confirma el aviso
    de Mercado Pago, como siempre). Abajo, el alias por si prefiere transferir.
  - **Transferencia**: el alias, y **"Mandar el comprobante por WhatsApp"** (al WhatsApp del local,
    con el turno escrito; el link del turno **no** va en el mensaje).
  - Si eligió Mercado Pago pero el local dejó de cobrar con Mercado Pago: transferencia.
  - **En una muestra** (Roble): el cartel de que no se cobra nada, como en la reserva.
- **Los modales del panel** (también los del panel del barbero y del cliente) quedan por encima del
  encabezado. La ✕ de "Nueva Reserva" ahora se llama "Cerrar la ventana" para los lectores de
  pantalla.
- **En la lista**, un turno cancelado con la seña sin pagar dice **"No se pagó"**, en gris.
- **De paso (lo encontraron las capturas):** en un celu chico (320 px), el encabezado del calendario
  (las flechas de la semana y "Hoy") se salía de la pantalla. Ahora entra.
- **Pruebas:** `probar-cobros` tiene la sección 5c (pagar la seña desde el link, por los tres
  caminos, y el "No se pagó"); `probar-turno-a-mano` controla que el encabezado no tape el modal.

## 3. Los pasos

No hace falta copia de seguridad: no se toca la base.

1. Publicar (parado en la carpeta del proyecto):
   ```
   cd C:\Users\Usuario\Desktop\ANDRETTA-UNIVERSO\desarrollo-web\finos-barbers
   git push origin retoque/arreglos-del-pase:main
   ```
   Hostinger deploya solo (tarda alrededor de un minuto).

## 4. Revisar (en el celu)

- [ ] **Roble → Reservar**, en una ventana de incógnito, eligiendo **Transferencia**. Abrí el link
      del turno: dice "Falta la seña para confirmarlo", con el alias y **"Mandar el comprobante por
      WhatsApp"**. Tocalo: se abre el chat del local con el turno escrito (sin el link).
- [ ] Otra reserva en Roble eligiendo **Mercado Pago**. En el link: "Es una muestra: no se cobra
      nada" (Roble está en demo; en un local activo con Mercado Pago ahí sale el botón para pagar).
- [ ] Cancelá los dos desde el link. En el **panel → Turnos**, esos turnos dicen **"No se pagó"**,
      no "Seña pendiente".
- [ ] **Panel → Turnos → Nueva Reserva**, en el celu: se ve el título "Nueva Reserva" y la ✕
      arriba a la derecha. Cerralo con la ✕.
- [ ] **Panel → Calendario**: tocá un turno. El detalle se ve entero, con la ✕.

## 5. Si algo sale mal

- **Volver atrás:** publicar el `main` anterior:
  ```
  git push --force-with-lease origin 5a044c0:main
  ```
  No hay nada que deshacer en la base.
