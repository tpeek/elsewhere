# Earth imagery

Day texture: [NASA Earth Observatory Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/). Blue Marble Next Generation data courtesy of Reto Stockli (NASA/GSFC) and NASA's Earth Observatory. The source is the July 2004 cloud-free global composite. Resized and JPEG-compressed for this simulation.

Night texture: [NASA/Goddard Space Flight Center Scientific Visualization Studio, SVS 2916](https://svs.gsfc.nasa.gov/2916/). Data courtesy of Marc Imhoff (NASA/GSFC) and Christopher Elvidge (NOAA/NGDC). Image by Craig Mayhew and Robert Simmon (NASA/GSFC). Converted to JPEG.

Cloud texture: [Daily Cloud Maps](https://github.com/matteason/daily-cloud-maps), NASA-derived cloud imagery for July 27, 2022. The alpha channel was converted to grayscale and resized.

Global textures and eight regional tiles are stored in public/scenes/earth as JPEGs. The legacy player uses 2048 × 1024 copies of the day and cloud maps in public/scenes/earth/legacy and shares the existing night map. The simulation uses historical composites.
