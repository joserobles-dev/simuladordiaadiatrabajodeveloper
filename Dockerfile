ARG PHP_VERSION=8.5
FROM php:${PHP_VERSION}-apache

RUN docker-php-ext-install pdo_mysql \
    && a2enmod rewrite headers \
    && rm -rf /var/www/html/*

COPY docker/apache-vhost.conf /etc/apache2/sites-available/000-default.conf
COPY docker/php/custom.ini /usr/local/etc/php/conf.d/zz-simulador.ini

# Se copia el proyecto dentro de /var/www/html/simuladordiaadiatrabajodeveloper
# para reproducir exactamente la URL del hosting:
# http://localhost:8080/simuladordiaadiatrabajodeveloper/
COPY . /var/www/html/simuladordiaadiatrabajodeveloper

WORKDIR /var/www/html
EXPOSE 80
