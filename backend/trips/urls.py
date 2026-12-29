from django.urls import path

from . import views

urlpatterns = [
    path("health", views.health),
    path("places", views.search_places),
    path("plan", views.plan),
    path("corridor", views.corridor),
]
