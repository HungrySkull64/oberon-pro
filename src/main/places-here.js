'use strict';
// This computer's list of where the media of projects is (known-places.js), in the app's
// settings folder.
const { app } = require('electron');
const path = require('path');
const { openPlaces } = require('./known-places');
const { writeSafely } = require('./project-files');

let places = null;

function placesHere() {
  places ||= openPlaces(path.join(app.getPath('userData'), 'known-places.json'), writeSafely);
  return places;
}

module.exports = { placesHere };
