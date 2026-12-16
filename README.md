# Delivery Route Optimization

An interactive simulation of delivering orders across a city. It finds an efficient route to visit delivery stops, while visualizing the city, truck, and route. You can adjust the number of orders and traffic conditions before starting the simulation.

## Features

- Generate a city and delivery stops.
- Optimize stop order with a Genetic Algorithm and `2-opt`.
- Find fastest travel times between stops with `Dijkstra`, accounting for one-way streets and traffic.
- Run the delivery simulation, adjust its speed, and optionally return to the depot.

## Run

Serve the project locally using a static web server, such as the Live Server VS Code extension, then open `index.html`. A local server is required for JavaScript modules.

## Technologies

HTML, CSS, and JavaScript with Canvas rendering; no external libraries required.
