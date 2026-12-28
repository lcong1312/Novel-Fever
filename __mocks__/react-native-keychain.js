let entry = false;
module.exports = {
  ACCESSIBLE: {AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'device'},
  STORAGE_TYPE: {AES_GCM_NO_AUTH: 'android-keystore'},
  setGenericPassword: jest.fn(async (username, password, {service}) => {
    entry = {username, password, service};
    return {service, storage: 'android-keystore'};
  }),
  getGenericPassword: jest.fn(async () => entry),
  resetGenericPassword: jest.fn(async () => {
    entry = false;
    return true;
  }),
};
