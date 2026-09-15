# 🍸 Mysterik Net • Mendoza Hotspots & Fiestas

Plataforma digital exclusiva y progresiva (PWA) de alto rendimiento para explorar, geolocalizar y reservar en las **4 experiencias y fiestas más icónicas de Mendoza, Argentina**:

---

## 🌟 Los 4 Hotspots Oficiales de Mendoza

1. **🍷 Martino Wines**
   - **Ubicación:** Mayor Drummond, Luján de Cuyo (Est. 1924).
   - **Propuesta:** Bodega boutique de autor, menú maridaje de pasos de alta cocina regional, cata de cepas inusuales de colección y sunsets mágicos en el parque entre viñedos centenarios.
   - **Identidad:** Logotipo oficial [`martino-logo.png`](martino-logo.png) integrado y galería fotográfica.

2. **🎸 La New Rock**
   - **Identidad:** *"La fiesta más icónica de Mendoza"*.
   - **Propuesta:** Evento masivo legendario. Clásicos del rock nacional argentino, pop, hits inoxidables de todas las épocas, despliegue escénico y sectores VIP.
   - **Reservas:** Mesas exclusivas y accesos directos coordinados por WhatsApp.

3. **🍸 La Upstairs**
   - **Identidad:** *"La fiesta más top de Mendoza"*.
   - **Ubicación:** Rooftop Bar en el Piso 17 del Hotel Sheraton Mendoza (Primitivo de la Reta 989, Ciudad).
   - **Propuesta:** Vista panorámica nocturna de 360° a toda la ciudad iluminada y la Cordillera de los Andes, coctelería de autor premium y line-ups de DJs exclusivos.

4. **🍻 Frankie en La Reserva Bar**
   - **Ubicación:** Complejo La Reserva Bar, calle Rivadavia (justo frente al Hotel Sheraton).
   - **Propuesta:** El punto neurálgico para after office, la mejor previa y noches distendidas entre amigos: patio cervecero al aire libre, cervezas tiradas, gin tonics tirados, tapas, picadas calientes y burgers caseras.

---

## 🚀 Arquitectura & Funcionalidades Destacadas

### 📲 1. Botón "Crear un acceso directo a la red"
- Botón prominente en la barra de navegación superior con diseño en gradiente dorado y animación de **radar pulsante continuo** (`goldenRadar`).
- Dispara la API nativa `beforeinstallprompt` en navegadores compatibles o abre un **modal interactivo guiado** con instrucciones paso a paso para anclar el acceso directo al menú o pantalla de inicio en:
  - **Android / Google Chrome** (Menú ⋮ ➔ *"Agregar a la pantalla principal"* o *"Instalar"*).
  - **iOS / Safari** (Botón Compartir ⎋ ➔ *"Agregar al Inicio"* ➕).

### 🗺️ 2. Motor de Mapas 100% Libre y sin Costo (OpenStreetMap + Leaflet)
- **Cero Dependencias de Pago & Cero Claves de API**:
  - Se eliminó cualquier servicio que requiera tarjeta de crédito o claves privadas (como Google Maps Platform o CartoDB con sus marcas de agua *"API KEY REQUIRED"*).
  - Funciona con servidores comunitarios de **OpenStreetMap** (`tile.openstreetmap.org` y `tile.openstreetmap.fr/hot`).
- **Modo Oscuro VIP Nativo**:
  - Implementado mediante filtro CSS optimizado por GPU (`.osm-dark-mode .leaflet-tile-pane`) para integrarse con la estética negra y dorada de la marca, manteniendo los nombres de calles y viñedos nítidos y legibles.
- **Selector de 3 Capas Libres**:
  - 🌙 **Oscuro VIP:** Experiencia nocturna elegante.
  - 🗺️ **Urbano Libre:** Mapa clásico de alta definición de OpenStreetMap.
  - 🌄 **Cálido:** OpenStreetMap Humanitario con relieve y contraste visual.
- **Navegación GPS Directa**:
  - Botones de un solo toque hacia **Google Maps** y **Waze** (`waze://`) en cada ficha y modal, delegando la ruta paso a paso al GPS nativo del dispositivo del usuario sin consumir cuotas de API.
- **Caché Offline en Service Worker (`sw.js`)**:
  - La caché `mysterik-tiles-v1` almacena los mosaicos de Gran Mendoza y Luján de Cuyo para que el mapa funcione incluso sin señal en viñedos o clubes nocturnos.

### 📋 3. Motor de Reservas Directas por WhatsApp
- Centralizado hacia la línea oficial: **`+54 9 261 709-4195`**.
- Formulario modal personalizado para cada lugar:
  - Nombre y Apellido.
  - Selector ágil de comensales (con botones `+` y `-`).
  - Momento de reserva (Hoy por la noche, Mañana, Fin de semana, etc.).
  - Selección de plan oficial del local.
  - Notas especiales (cumpleaños, vista, celiaquía).
- **Previsualización en tiempo real** del mensaje estructurado antes del envío, con respaldo automático al portapapeles.

### 🌐 4. Sistema Multilingüe Completo (I18N)
- Conmutador en cabecera para **Español (ES)**, **Inglés (EN)** y **Portugués (PT)**.
- Traducción integral de botones, descripciones, formularios, estados de mapa y modales.

### 🔞 5. Puerta de Verificación de Mayoría de Edad (+18 Gate)
- Control de ingreso con confirmación de mayoría de edad para cumplir con normativas sobre bebidas alcohólicas y locales nocturnos, con persistencia en `localStorage`.

---

## 📂 Estructura del Repositorio

```text
MiSuperTienda/
├── index.html          # Aplicación principal SPA (Tailwind CSS, FontAwesome, Leaflet)
├── manifest.json       # Manifiesto PWA para instalación en Android, iOS y Escritorio
├── sw.js               # Service Worker v7 con caché de aplicación y mapa offline
├── logomysterik.png    # Isologotipo oficial de Mysterik Net
├── martino-logo.png    # Logotipo oficial de Bodega Martino Wines
└── README.md           # Documentación arquitectónica completa
```

---

## 💻 Ejecución Local

Para probar la plataforma en tu entorno local:

```bash
# Iniciar un servidor HTTP local (puerto 8080)
python -m http.server 8080

# Abrir en el navegador
http://localhost:8080
```

---

## 🔒 Licencia & Términos
Plataforma desarrollada para **Mysterik Net**. Los mapas y mosaicos geográficos se proveen bajo licencia abierta **© OpenStreetMap contributors**.
